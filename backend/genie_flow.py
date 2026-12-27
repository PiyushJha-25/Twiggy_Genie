"""One grounded turn. A planner can propose an edit but cannot invoke a privileged tool."""
import re
import secrets
from time import time
from uuid import uuid4

import nvidia
from commerce.contracts import Filters, Restrictions, Search, Challenge
from genie_tools import Refusal, public
from commerce.catalogue import grounded_suggestions, stricter

QUESTIONS = {
    "dish": ("Which dish should I use?", "Kaunsi dish chahiye?"),
    "restaurant": ("Which restaurant?", "Kaunsa restaurant?"),
    "order": ("Which order? Please open it in order history.", "Kaunsa order? Order history mein dekhiye."),
    "quantity": ("How many portions?", "Kitni plates?"),
    "diet": ("Which dietary restrictions should I apply?", "Kya dietary restrictions hain?"),
    "request": ("What would you like to eat?", "Kya khana chahenge?"),
}


def compact(item):
    return {k: item[k] for k in ("dish_id", "price_paise", "quantity", "spice_level") if k in item}


def redact(text):
    text = re.sub(r"(?i)\b(?:bearer\s+\S+|nvapi-\S+|eyJ[\w.-]+|\w+://\S+|[\w.+-]+@[\w.-]+)", "[private]", text)
    return re.sub(r"(?<!\d)\d{9,}(?!\d)", "[private]", text)


def context(message, memory, cart, history):
    return {"message": message, "last_requests": [t["message"] for t in history[-4:]],
            "options": [dict(compact(row), choice=i, restaurant_id=row["restaurant_id"])
                        for i, row in enumerate(memory.get("cards", []), 1)],
            "restaurant_ids": list(dict.fromkeys(row["restaurant_id"] for row in memory.get("cards", []))),
            "cart": [compact(row) for row in cart["items"]],
            "preferences": memory.get("filters", {}), "budget_paise": cart["budget_paise"],
            "city": cart["destination"]["city"],
            "diet": cart["effective_diet"], "allergens": cart["excluded_allergens"],
            "has_order": bool(memory.get("order"))}


def numbered_add(message, cards):
    """Resolve only unambiguous adds to the displayed list. No user text grants consent."""
    if not cards:
        return None
    text = " ".join(message.casefold().rstrip(".!").split())
    match = re.fullmatch(
        r"(pehla|pahla|pehle|doosra|dusra|teesra) (?:wala|waala) "
        r"(ek|do|teen|[1-9][0-9]?) (?:plates?|portions?) (?:cart (?:mein|me) )?add (?:karo|kar do)", text)
    if match:
        choice = {"pehla": 1, "pahla": 1, "pehle": 1, "doosra": 2, "dusra": 2, "teesra": 3}[match[1]]
        count = int({"ek": 1, "do": 2, "teen": 3}.get(match[2], match[2]))
    else:
        english = re.fullmatch(r"(?:add|put) (?:the )?(first|second|third|1st|2nd|3rd) "
                               r"(?:option|one|dish)(?: (?:for |to )?(?:my |the )?cart)?"
                               r"(?:,? (one|two|three|[1-9][0-9]?) (?:plates?|portions?))?", text)
        hindi = re.fullmatch(r"(पहला|पहली|दूसरा|दूसरी|तीसरा|तीसरी) (?:विकल्प|खाना) "
                             r"(?:कार्ट में )?जोड़ो", text)
        numeric = re.fullmatch(r"(?:add|put) option ([1-9]|1[0-2])(?: to (?:my|the) cart)?", text)
        if not english and not hindi and not numeric:
            return None
        choice = ({"first": 1, "1st": 1, "second": 2, "2nd": 2, "third": 3, "3rd": 3}.get(english[1])
                  if english else int(numeric[1]) if numeric else
                  {"पहला": 1, "पहली": 1, "दूसरा": 2, "दूसरी": 2, "तीसरा": 3, "तीसरी": 3}[hindi[1]])
        count = {"one": 1, "two": 2, "three": 3}.get(english[2], int(english[2]) if english and english[2] and english[2].isdigit() else 1) if english else 1
    if choice > len(cards) or count > 50:
        return nvidia.Plan(intent="clarify", question="dish" if choice > len(cards) else "quantity",
                           hinglish=True)
    return nvidia.Plan(intent="add_to_cart", choice=choice, quantity=count,
                       hinglish=bool(match or hindi))


HATA_CUE = re.compile(r"\b(?:hata\s*(?:do|de|den|d[io])|hataao|hatao|hatado|nikal\s*do)\b|(?:हटाओ|हटा\s+दो)", re.I)
REMOVE_CUE = re.compile(r"\b(?:remove|drop|delete)\b", re.I)
CONDITION_WORD = re.compile(
    r"\b(?:condition|conditions|filter|filters|constraint|constraints|restriction|restrictions|"
    r"preference|preferences)\b", re.I)
HARD_REMOVE = re.compile(
    r"\b(?:diet|dietary|veg|vegetarian|jain|eggetarian|nonveg|non-?veg|allerg\w*|egg|eggs|"
    r"peanut|peanuts|dairy|milk|gluten|soy|soya|shellfish|tree[\s_]?nuts?|nuts?|exclusion|exclusions)\b", re.I)
BUDGET_REMOVE = re.compile(
    r"\b(?:budget|price|cost|cap|rupee\w*|rs\.?|inr|paisa|paise)\b|₹", re.I)
CITY_REMOVE = re.compile(
    r"\b(?:city|location|bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune)\b", re.I)


def search_filters(filters):
    return {**{key: value for key, value in filters.items() if key in Search.model_fields},
            "include_incompatible": False, "is_open": True, "limit": 8}


CUISINES = {
    "south indian": "South Indian", "north indian": "North Indian", "street food": "Street Food",
    "biryani": "Biryani", "chinese": "Chinese", "seafood": "Seafood",
    "healthy": "Healthy", "desserts": "Desserts", "dessert": "Desserts", "दक्षिण भारतीय": "South Indian",
    "उत्तर भारतीय": "North Indian", "चाइनीज": "Chinese",
}


def mentioned_cuisine(message):
    for phrase, cuisine in sorted(CUISINES.items(), key=lambda row: -len(row[0])):
        if (phrase in message if any(ord(char) > 127 for char in phrase) else
                re.search(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", message, re.I)):
            return cuisine
    return None


def vague_initial_request(message, memory):
    """Ask once for a food preference when the opening request supplies no food direction."""
    if memory.get("cards") or memory.get("filters"):
        return False
    text = re.sub(r"[^\w\s]", " ", message.casefold()).strip()
    words = set(text.split())
    vague = {"something", "anything", "nice", "good", "tasty", "surprise", "me", "please", "a", "some",
             "suggest", "recommend", "food", "meal", "dishes", "what", "should", "i", "eat", "for",
             "lunch", "dinner"}
    return bool(words & {"something", "anything", "surprise"} or text == "what should i eat") and words <= vague


def local_followup_plan(message, memory, cart=None):
    """Read-only, unambiguous follow-ups; writes still require MCP and a review."""
    text = " ".join(message.casefold().split())
    # A standalone budget revision is discovery, even without "show food".
    # Keep writes in the reviewed MCP path and let restrict() enforce the cap.
    if (memory.get("filters") and nvidia.price_cap(message) and
            re.search(r"\b(?:budget|max(?:imum)?|limit|cap|under|below|within)\b", text)
            and not nvidia.MUTATION_WORDS.search(message)
            and not re.search(r"\b(?:add|put|order|checkout|preview|cart|track|cancel|reorder|replace|remove)\b",
                              message, re.I)):
        return nvidia.Plan(intent="search_restaurants", hinglish=nvidia.is_hinglish(message))
    menu = re.fullmatch(r"(?:show|open) (?:the )?menu (?:for|at|of) "
                        r"(?:option ([1-9]|1[0-2])|(?:the )?(first|second|third) (option|restaurant))", text)
    if menu:
        cards = memory.get("cards", [])
        ordinal = {"first": 1, "second": 2, "third": 3}
        if menu[1]:
            index = int(menu[1]) - 1
            store = cards[index]["restaurant_id"] if index < len(cards) else None
        else:
            index = ordinal[menu[2]] - 1
            restaurants = list(dict.fromkeys(row["restaurant_id"] for row in cards))
            store = (restaurants[index] if index < len(restaurants) else None) if menu[3] == "restaurant" else (
                cards[index]["restaurant_id"] if index < len(cards) else None)
        return nvidia.Plan(intent="get_menu", restaurant_id=store) if store else nvidia.Plan(intent="clarify", question="restaurant")
    quantity = re.fullmatch(r"(?:make it|set it to|change it to) (one|two|three|[1-9][0-9]?)", text)
    if quantity:
        if not cart or len(cart["items"]) != 1:
            return nvidia.Plan(intent="clarify", question="dish")
        count = {"one": 1, "two": 2, "three": 3}.get(quantity[1], quantity[1])
        return nvidia.Plan(intent="add_to_cart", action="set", quantity=int(count))
    if re.fullmatch(r"(?:show|find|suggest) (?:me )?(?:some )?(?:cheaper|less expensive|sasta|saste) (?:options?|alternatives?|meals?|dishes?)", text):
        return nvidia.Plan(intent="search_restaurants", cheaper=True, hinglish=nvidia.is_hinglish(message))
    if re.fullmatch(r"(?:show|find|suggest) (?:me )?(?:more |other )?(?:options?|alternatives?|meals?|dishes?)", text):
        return nvidia.Plan(intent="search_restaurants", hinglish=nvidia.is_hinglish(message))
    cuisine = mentioned_cuisine(message)
    if cuisine and re.search(r"\b(?:same|preferences?|but|with|instead|dikhao|chahiye|show|find|options?)\b|(?:वही|दिखाओ|दिखाइए|विकल्प)", message, re.I):
        return nvidia.Plan(intent="search_restaurants", cuisine=cuisine, hinglish=nvidia.is_hinglish(message))
    if re.fullmatch(r"(?:checkout|check out|review (?:my |the )?order|order preview|preview (?:my |the )?order)", text):
        return nvidia.Plan(intent="preview_order")
    if re.fullmatch(r"(?:track (?:(?:my|the) )?(?:current )?order|where is my order)", text):
        return nvidia.Plan(intent="track_order")
    if re.fullmatch(r"(?:cancel (?:(?:my|the) )?(?:current )?order)", text):
        return nvidia.Plan(intent="cancel_order")
    if re.fullmatch(r"(?:show|view) (?:my |the )?cart", text):
        return nvidia.Plan(intent="view_cart")
    return None


def local_search_plan(message, memory, *, strict=False):
    if not nvidia.looks_like_discovery(message):
        return None
    rules = nvidia.message_constraints(message)
    cuisine = mentioned_cuisine(message)
    if strict and not (any(key != "hinglish" for key in rules) or cuisine or re.fullmatch(r"(?:show|find) (?:me )?(?:food|meals?|options?)", message.casefold().strip())):
        return None
    allowed = ("diet", "allergens", "max_price_paise", "max_eta_minutes", "spice_level", "city")
    data = {key: rules[key] for key in allowed if key in rules}
    if cuisine:
        data["cuisine"] = cuisine
    return nvidia.Plan(intent="search_restaurants", hinglish=bool(
        rules.get("hinglish") or memory.get("hinglish", False)), **data)


def followup_removal(message, memory):
    clauses = [part for clause in re.split(r"[.!?;,\n]+", message)
               for part in re.split(r"\b(?:and|aur)\b", clause, flags=re.I) if part.strip()]
    if re.search(r"\bcart\b", message, re.I):
        return None
    targets = []
    for clause in clauses:
        hinglish_cue = HATA_CUE.search(clause)
        if hinglish_cue:
            targets.append(clause[:hinglish_cue.end()])
        elif REMOVE_CUE.search(clause) and CONDITION_WORD.search(clause):
            targets.append(clause)
    if not targets:
        return None
    text = " ".join(targets)
    if HARD_REMOVE.search(text) or BUDGET_REMOVE.search(text) or CITY_REMOVE.search(text):
        return ("refuse",)
    removals = []
    if re.search(r"\b(?:spicy|spice|teekha|teekhi|teekh[ai]|mirchi)\b|(?:तीखा|मिर्च)", text, re.I):
        removals.append("spice_level")
    if re.search(r"\b(?:eta|delivery\s*(?:time)?|time\s*limit|minutes?|mins?|duration)\b", text, re.I):
        removals.append("max_eta_minutes")
    if re.search(r"\b(?:dish(?:\s*name)?|item(?:\s*name)?)\b", text, re.I):
        removals.extend(["dish_name", "restaurant_name"])
    if re.search(r"\b(?:cuisine|restaurant)\b", text, re.I):
        removals.append("cuisine")
    if not removals:
        return None
    filters = memory.setdefault("filters", {})
    for key in removals:
        filters.pop(key, None)
    plan = nvidia.Plan(intent="search_restaurants",
                       hinglish=bool(nvidia.is_hinglish(message) or memory.get("hinglish", False)))
    return ("search", plan, search_filters(filters), set(removals))


def restrict(plan, memory, message, removed=frozenset()):
    filters = memory.setdefault("filters", {})
    rules = nvidia.message_constraints(message)
    for key in removed:
        rules.pop(key, None)
    args = plan.model_dump(include=set(Search.model_fields), exclude_unset=True, exclude_none=True)
    if args.get("dish_name"):
        args["dish_name"] = nvidia.normalize_dish_name(args["dish_name"])
    if args.get("dish_name") and nvidia.generic_dish_name(args["dish_name"]):
        args.pop("dish_name")
    # Never relax diet or allergen exclusions through chat. Profile policy is enforced by MCP.
    diet = stricter(filters.get("diet"), args.get("diet"), rules.get("diet"))
    if diet:
        filters["diet"] = diet
    excluded = set(filters.get("allergens", [])).union(args.get("allergens", [])).union(rules.get("allergens", []))
    if excluded or "allergens" in filters:
        filters["allergens"] = sorted(excluded)
    if "city" in rules:
        filters["city"] = rules["city"]
    elif "city" not in filters and args.get("city"):
        filters["city"] = args["city"]
    if "max_price_paise" in rules:
        filters["max_price_paise"] = rules["max_price_paise"]
    elif "max_price_paise" in args and "max_price_paise" not in filters:
        filters["max_price_paise"] = args["max_price_paise"]
    if "spice_level" in rules:
        filters["spice_level"] = rules["spice_level"]
    elif "spice_level" in args and "spice_level" not in filters:
        filters["spice_level"] = args["spice_level"]
    if "max_eta_minutes" in rules:
        filters["max_eta_minutes"] = rules["max_eta_minutes"]
    elif "max_eta_minutes" in args and "max_eta_minutes" not in filters:
        filters["max_eta_minutes"] = args["max_eta_minutes"]
    cuisine = mentioned_cuisine(message)
    if cuisine:
        filters["cuisine"] = cuisine
    elif "cuisine" in args and "cuisine" not in filters:
        filters["cuisine"] = args["cuisine"]
    for key in ("dish_name", "restaurant_name", "min_rating", "min_dish_rating", "max_prep_minutes"):
        if key in args and key not in filters:
            filters[key] = args[key]
    if "sort" in args:
        filters["sort"] = args["sort"]
    return {**args, **filters, "include_incompatible": False, "is_open": True, "limit": 8}


SOFT_FILTER_LABELS = {
    "spice_level": ("spicy filter", "spicy condition"),
    "max_eta_minutes": ("ETA limit", "ETA limit"),
    "dish_name": ("dish-name filter", "dish-name filter"),
    "restaurant_name": ("restaurant-name filter", "restaurant-name filter"),
    "cuisine": ("cuisine filter", "cuisine filter"),
    "max_prep_minutes": ("prep-time limit", "prep-time limit"),
    "min_price_paise": ("minimum price", "minimum price"),
    "min_rating": ("minimum rating", "minimum rating"),
    "min_dish_rating": ("minimum dish rating", "minimum dish rating"),
}


def describe_filters(args):
    english, hindi = [], []
    if args.get("city"):
        english.append(f"city {args['city']}")
        hindi.append(f"city {args['city']}")
    if args.get("diet"):
        english.append(f"{args['diet']} diet")
        hindi.append(f"{args['diet']} diet")
    if args.get("allergens"):
        labels = ", ".join(args["allergens"])
        english.append(f"excluding {labels}")
        hindi.append(f"{labels} excluded")
    if args.get("max_price_paise") is not None:
        money = f"₹{args['max_price_paise']/100:.2f}"
        english.append(f"up to {money}")
        hindi.append(f"{money} tak")
    if args.get("max_eta_minutes") is not None:
        english.append(f"ETA ≤{args['max_eta_minutes']} min")
        hindi.append(f"ETA ≤{args['max_eta_minutes']} min")
    if args.get("spice_level") is not None:
        english.append(f"spice level {args['spice_level']}")
        hindi.append(f"spice level {args['spice_level']}")
    if args.get("dish_name"):
        english.append(f"dish matching '{args['dish_name']}'")
        hindi.append(f"dish '{args['dish_name']}'")
    if args.get("restaurant_name"):
        english.append(f"restaurant matching '{args['restaurant_name']}'")
        hindi.append(f"restaurant '{args['restaurant_name']}'")
    if args.get("cuisine"):
        english.append(f"cuisine {args['cuisine']}")
        hindi.append(f"cuisine {args['cuisine']}")
    return (", ".join(english) or "the current filters", ", ".join(hindi) or "current filters")


class Turn:
    def __init__(self, tools, emit, memory, history):
        self.tools, self.emit = tools, emit
        self.memory, self.history = memory, history
        self.pending = None
        self.hi = memory.get("_profile_language") == "hi-IN" or memory.get("hinglish", False)

    def say(self, english, hindi):
        return hindi if self.hi else english

    def ask(self, kind, name, arguments, summary):
        self.pending = dict(kind=kind, name=name, arguments=arguments, summary=summary,
                            nonce=secrets.token_urlsafe(24), deadline=int(time()) + 300)
        self.emit("confirmation", kind=kind, summary=public(summary),
                  nonce=self.pending["nonce"], deadline=self.pending["deadline"])
        return self.say("Please review and approve or decline.", "Details dekh kar approve ya decline karein.")

    def show_cart(self, cart):
        self.emit("cart", **public(cart))
        if not cart["items"]:
            return self.say("Your cart is empty.", "Cart khaali hai.")
        return self.say("Cart total", "Cart ka total") + f" ₹{cart['total_paise']/100:.2f}."

    def show_order(self, data):
        self.memory["order"] = data["order_id"]
        self.emit("order", **public(data))
        return self.say("Simulated order", "Simulated order ka status") + ": " + data["status"]

    async def approve(self, pending):
        name, args, summary = pending["name"], pending["arguments"], pending["summary"]
        if name == "add_to_cart":
            cart = await self.tools.call("view_cart")
            if (cart["version"], cart["profile_version"]) != (args["cart_version"], summary["profile_version"]):
                raise Refusal("STALE_CART", {})
        try:
            data = await self.tools.call(name, **args)
        except Refusal as error:
            fields = error.details
            if error.code == "BUDGET_EXCEEDED" and name == "add_to_cart" and fields.get("budget_approval"):
                return self.ask("budget", name, {**args, "budget_approval": fields["budget_approval"]},
                                {**summary, **public(fields)})
            if error.code == Challenge.model_fields["code"].default and name == "place_order":
                return self.ask("high_value", name, {**args, "challenge_id": fields["challenge_id"]},
                                {**summary, **public(fields)})
            raise
        if name == "add_to_cart":
            return self.show_cart(data)
        return self.show_order(data)

    async def no_match(self, args, source):
        en_filters, hi_filters = describe_filters(args)
        relaxed = {key: value for key, value in args.items() if key not in SOFT_FILTER_LABELS}
        relaxed["offset"] = 0
        relaxed["limit"] = 20
        removed = [key for key in SOFT_FILTER_LABELS if key in args and args[key] not in (None, 0)]
        alt_total = None
        names = []
        if source == "search" and removed:
            alternative = await self.tools.call("search_restaurants", **relaxed)
            alt_total = alternative["total"]
            names = [dish["name"] for store in alternative["restaurants"]
                     for dish in store["matching_dishes"] if dish["eligible"] and dish["within_budget"] is not False]
        suggested, nearby = grounded_suggestions(args.get("dish_name") or args.get("restaurant_name") or "", names)
        relaxed_en = ", ".join(SOFT_FILTER_LABELS[key][0] for key in removed)
        relaxed_hi = ", ".join(SOFT_FILTER_LABELS[key][1] for key in removed)
        if self.hi:
            text = (f"{hi_filters} ke liye koi match nahi mila. Ye catalogue ke actual results hain; "
                    "maine diet, allergen, budget, city ya ETA restrictions khud se nahi badli.")
            if alt_total:
                text += (f" Optional {relaxed_hi} hata kar baaki restrictions ke saath {alt_total} eligible "
                         "catalogue option(s) milte hain. Kya broader search chalauun?")
                if suggested or nearby:
                    text += " Listed alternatives, requested dish nahi: " + ", ".join((suggested + nearby)[:3]) + "."
            elif source == "search" and removed:
                text += " Optional filters hata kar bhi eligible option nahi mila."
            else:
                text += " Kaunsa filter badlein?"
            return text
        text = (f"No matches for {en_filters}. This reflects the current catalogue; I did not relax "
                "your diet, allergen, budget, city or ETA restrictions.")
        if alt_total:
            text += (f" Without the optional {relaxed_en}, {alt_total} eligible catalogue option(s) exist under the "
                     "remaining restrictions. Should I run that broader search?")
            if suggested or nearby:
                text += " Listed alternatives, not the requested dish: " + ", ".join((suggested + nearby)[:3]) + "."
        elif source == "search" and removed:
            text += " Even without the optional filters, no eligible option exists under the remaining restrictions."
        else:
            text += " Which filter can we change?"
        return text

    async def discover(self, plan, args, cart):
        swapping = plan.milder or plan.action == "replace"
        if swapping:
            lines = cart["items"]
            if len(lines) != 1 and not plan.old_dish_id:
                return self.say(*QUESTIONS["dish"])
            old = next((row for row in lines if not plan.old_dish_id or row["dish_id"] == plan.old_dish_id), None)
            if not old:
                return self.say(*QUESTIONS["dish"])
            self.memory["swap"] = compact(old) | {"cart_version": cart["version"]}
            if plan.milder:
                args.pop("spice_level", None)
                self.memory["filters"].pop("spice_level", None)
                args.pop("dish_name", None)
                args["limit"] = 50
        else:
            self.memory.pop("swap", None)
        if plan.cheaper:
            args["sort"] = "price"
            compare = cart["items"] or self.memory.get("cards")
            if not compare:
                return self.say("Cheaper than which meal? Pick a numbered option or a cart item first.",
                                "Kis meal se sasta? Pehle option ya cart item chuniye.")
            price = compare[0]["price_paise"] - 1
            args["max_price_paise"] = min(price, args.get("max_price_paise", price))
        source = "menu" if plan.intent == "get_menu" or swapping else "search"
        if plan.intent == "get_menu" or swapping:
            store = cart["restaurant_id"] if swapping else plan.restaurant_id or self.memory.get("restaurant") or cart["restaurant_id"]
            if not store:
                return self.say(*QUESTIONS["restaurant"])
            menu = await self.tools.call("get_menu", restaurant_id=store,
                                         **{k: v for k, v in args.items() if k in Filters.model_fields})
            pairs = [(menu["restaurant"], menu["dishes"])]
        else:
            found = await self.tools.call("search_restaurants", **args)
            pairs = [(r, r["matching_dishes"]) for r in found["restaurants"]]
        cards = []
        for store, dishes in pairs:
            for item in dishes:
                if swapping and (item["dish_id"] == old["dish_id"] or
                                 (plan.milder and item["spice_level"] >= old["spice_level"])):
                    continue
                if (item["eligible"] and item["within_budget"] is not False and
                        (args.get("max_price_paise") is None or item["price_paise"] <= args["max_price_paise"])):
                    cards.append({**item, "restaurant_id": store["id"], "restaurant": store["name"],
                                  "applied_filters": args})
        if args.get("sort") == "price" or plan.cheaper:
            cards.sort(key=lambda item: item["price_paise"])
        if args.get("sort") == "eta":
            cards.sort(key=lambda item: item["eta"]["minutes"])
        previous = {row["dish_id"] for row in self.memory.get("cards", [])}
        if not plan.cheaper and re.search(r"\b(?:alternatives?|other options?)\b|विकल्प", getattr(self, "current_message", ""), re.I):
            cards.sort(key=lambda item: item["dish_id"] in previous)
        chosen = []
        families, restaurants = set(), set()
        def family(item):
            return re.sub(r"\s*\((?:Regular|Large|Special|Combo)\)\s*$", "", item["name"], flags=re.I).casefold()
        for distinct in ("restaurant", "family", "remaining"):
            for item in cards:
                if len(chosen) >= 12:
                    break
                if item in chosen:
                    continue
                key = family(item)
                if distinct == "restaurant" and (item["restaurant_id"] in restaurants or key in families):
                    continue
                if distinct == "family" and key in families:
                    continue
                chosen.append(item)
                families.add(key)
                restaurants.add(item["restaurant_id"])
        cards = chosen
        self.memory["cards"] = cards
        self.memory["restaurant"] = cards[0]["restaurant_id"] if cards else None
        if not cards:
            return await self.no_match(args, source)
        for index, item in enumerate(cards[:12], 1):
            self.emit("recommendation", position=index, dish=item)
            if index == 1:
                self.emit("text_delta", text=self.say("First match", "Pehla option")
                          + f" ₹{item['price_paise']/100:.2f}, ~{item['eta']['minutes']} min. ")
        return self.say("Please check the listed allergens with the restaurant. Which number would you like?",
                        "Restaurant se allergens check karein. Kaunsa number chahiye?")

    async def edit(self, plan, cart, rules):
        items = {row["dish_id"]: row for row in cart["items"]}
        cards = self.memory.get("cards", [])
        choices = {row["dish_id"]: row for row in cards}
        if plan.choice and plan.choice > len(cards):
            return self.say(*QUESTIONS["dish"])
        if plan.choice and plan.dish_id and cards[plan.choice - 1]["dish_id"] != plan.dish_id:
            return self.say(*QUESTIONS["dish"])
        target = cards[plan.choice - 1]["dish_id"] if plan.choice else plan.dish_id
        old = plan.old_dish_id
        swap = self.memory.get("swap")
        if swap and target in choices and plan.action in ("add", "replace"):
            if swap["cart_version"] != cart["version"]:
                raise Refusal("STALE_CART", {})
            old = swap["dish_id"]
            plan = plan.model_copy(update={"action": "replace", "quantity": swap["quantity"]})
        if len(items) == 1:
            if plan.action in ("remove", "set") and not target:
                target = next(iter(items))
            if plan.action == "replace" and not old:
                old = next(iter(items))
        if plan.action == "replace" and old not in items:
            if plan.milder and not target:
                return await self.discover(plan, rules, cart)
            return self.say(*QUESTIONS["dish"])
        source = items if plan.action in ("remove", "set") else choices | items
        if target not in source:
            if plan.dish_name or plan.milder:
                return await self.discover(plan, rules, cart)
            return self.say(*QUESTIONS["dish"])
        row = source[target]
        args = dict(action=plan.action, dish_id=target, quantity=plan.quantity, cart_version=cart["version"],
                    profile_version=cart["profile_version"])
        if plan.action == "replace":
            args["old_dish_id"] = old
        if plan.action != "remove":
            args.update(self.restrictions())
        summary = dict(edit=args.copy(), selected=row, current=cart["items"], profile_version=cart["profile_version"],
                       current_total_paise=cart["total_paise"])
        switching = cart["restaurant_id"] and row.get("restaurant_id", cart["restaurant_id"]) != cart["restaurant_id"]
        if switching:
            args["approve_switch"] = True
        return self.ask("switch" if switching else "edit", "add_to_cart", args, summary)

    def restrictions(self):
        filters = self.memory.get("filters", {})
        return Restrictions(diet=filters.get("diet"), allergens=filters.get("allergens", []),
                            budget_paise=filters.get("max_price_paise")).model_dump(exclude_none=True)

    async def respond(self, message):
        self.current_message = message
        self.hi = self.memory["hinglish"] = (
            self.memory.get("_profile_language") == "hi-IN" or nvidia.is_hinglish(message))
        cart = await self.tools.call("view_cart")
        self.emit("planning")
        if message.casefold().strip() in ("reset preferences", "preferences reset karo"):
            self.memory.clear()
            self.emit("constraints", filters={})
            return self.say("Chat preferences reset. Your saved profile and basket rules still apply.",
                            "Chat preferences reset. Profile aur cart ke rules ab bhi lagu hain.")
        cards = self.memory.get("cards", [])
        if not re.search(r"\w", message, re.UNICODE):
            self.emit("planned", intent="clarify", source="input", option_count=len(cards), has_selection=False)
            return self.say("Please name a dish, cuisine or food preference.",
                            "Kripya dish, cuisine ya khane ki pasand batayein.")
        if vague_initial_request(message, self.memory):
            self.emit("planned", intent="clarify", source="ambiguity", option_count=0, has_selection=False)
            return self.say("What kind of food or cuisine would you like?", "Kis tarah ka khana ya cuisine chahiye?")
        plan = numbered_add(message, cards)
        route = "ordinal" if plan else "provider"
        filters = None
        if plan is None:
            change = followup_removal(message, self.memory)
            if change and change[0] == "refuse":
                self.emit("planned", intent="clarify", source="followup", option_count=len(cards),
                          has_selection=False)
                return self.say(
                    "I cannot remove diet, allergen, budget or city restrictions from chat. They stay enforced. "
                    "Change your profile or give a different city or budget.",
                    "Diet, allergen, budget ya city restriction main chat se hata nahi sakta. Ye safe rules lagu "
                    "rahenge. Profile settings badlein ya naya city/budget batayein.")
            if change:
                route = "followup"
                plan, filters = change[1], change[2]
                removed = change[3]
        if plan is None:
            local = local_followup_plan(message, self.memory, cart)
            if local is not None:
                plan, route = local, "followup_local"
                if plan.cheaper or re.search(r"\b(?:alternatives?|other options?)\b|विकल्प", message, re.I):
                    self.memory.setdefault("filters", {}).pop("dish_name", None)
                    self.memory["filters"].pop("restaurant_name", None)
        if plan is None:
            try:
                plan = await nvidia.plan(context(message, self.memory, cart, self.history), notify=self.emit)
            except nvidia.PlannerError as error:
                code = str(error)
                local = local_search_plan(message, self.memory, strict=code != "INVALID_PLAN") if code in (
                    "INVALID_PLAN", "MODEL_UNAVAILABLE", "MODEL_UNCONFIGURED", "QUOTA_LIMIT") else None
                if local is None:
                    raise
                plan, route = local, "local"
            rules = nvidia.message_constraints(message)
            store = plan.restaurant_id or self.memory.get("restaurant") or cart["restaurant_id"]
            if route == "provider" and plan.intent in ("clarify", "get_menu") and any(
                    key != "hinglish" for key in rules) and nvidia.looks_like_discovery(message) and (
                    plan.intent == "clarify" or not store):
                local = local_search_plan(message, self.memory)
                if local is not None:
                    plan, route = local, "local"
        self.emit("planned", intent=plan.intent, source=route, option_count=len(cards),
                  has_selection=bool(plan.choice or plan.dish_id))
        # The current user message (or an explicit saved language) controls the reply.
        # A planner's stale language flag must not carry Hinglish into an English turn.
        self.hi = self.memory["hinglish"] = (
            self.memory.get("_profile_language") == "hi-IN" or nvidia.is_hinglish(message))
        name = plan.intent
        if route == "followup":
            filters = restrict(plan, self.memory, message, removed)
            if cart["budget_paise"] and filters.get("max_price_paise"):
                cap = min(cart["budget_paise"], filters["max_price_paise"])
                self.memory["filters"]["max_price_paise"] = filters["max_price_paise"] = cap
            self.emit("constraints", filters=self.memory.get("filters", {}))
            return await self.discover(plan, filters, cart)
        if name == "clarify":
            return self.say(*QUESTIONS[plan.question])
        if name == "view_cart":
            return self.show_cart(cart)
        if name in ("cancel_order", "track_order"):
            supplied = re.findall(r"\b[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}\b", message)
            if len(supplied) > 1:
                return self.say(*QUESTIONS["order"])
            order_id = supplied[0] if supplied else self.memory.get("order")
            if not order_id:
                return self.say(*QUESTIONS["order"])
            order = await self.tools.call("track_order", order_id=order_id)
            if name == "cancel_order" and order["can_cancel"]:
                return self.ask("cancel", name, {"order_id": order_id}, order)
            return self.show_order(order)
        filters = restrict(plan, self.memory, message)
        if cart["budget_paise"] and filters.get("max_price_paise"):
            cap = min(cart["budget_paise"], filters["max_price_paise"])
            self.memory["filters"]["max_price_paise"] = filters["max_price_paise"] = cap
        self.emit("constraints", filters=self.memory.get("filters", {}))
        if name in ("search_restaurants", "get_menu"):
            return await self.discover(plan, filters, cart)
        if name == "add_to_cart":
            return await self.edit(plan, cart, filters)
        if name == "preview_order":
            rules = self.restrictions()
            if rules.get("budget_paise") == cart["restrictions"].get("budget_paise"):
                rules.pop("budget_paise", None)
            preview = await self.tools.call(name, **rules)
            args = dict(confirmation_id=preview["confirmation_id"], confirmed=True,
                        idempotency_key=uuid4().hex)
            return self.ask("checkout", "place_order", args, public(preview))
        return self.say(*QUESTIONS["request"])
