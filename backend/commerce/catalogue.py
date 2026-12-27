"""Catalogue projections and safety policy. Descriptions never enter these decisions."""
from difflib import get_close_matches
from math import asin, ceil, cos, radians, sin, sqrt
import re

from sqlalchemy import func, or_, select
from sqlalchemy.orm import aliased, selectinload

from models import Address, Dish, Profile, Restaurant
from .contracts import (
    CommerceError, Destination, DishInfo, ETA, ExploreResults, ExploreSearch, Match, Menu, MenuView,
    RestaurantInfo, Results, Restrictions, Search,
)

CENTRES = {
    "Bengaluru": (12.9716, 77.5946), "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867), "Mumbai": (19.0760, 72.8777),
    "Chennai": (13.0827, 80.2707), "Pune": (18.5204, 73.8567),
}
DIET_PRIORITY = ("jain", "veg", "eggetarian", "nonveg")


def clean_query(value):
    return " ".join(value.split()) if value else None


def grounded_suggestions(query, labels):
    """Suggest existing catalogue labels only; never turn a suggestion into a cart edit."""
    words = re.findall(r"[\w]+", (clean_query(query) or "").casefold())
    if not words or not any(len(word) >= 3 and word.isalpha() for word in words):
        return [], []
    available = sorted(set(labels), key=str.casefold)
    vocabulary = sorted({word for label in available for word in re.findall(r"[\w]+", label.casefold())})
    corrected = [word if word in vocabulary else next(iter(get_close_matches(word, vocabulary, n=1, cutoff=.78)), word)
                 for word in words]
    phrase = " ".join(corrected)
    suggestions = [label for label in available if phrase in label.casefold() and query.casefold() not in label.casefold()][:3]
    shared = [word for word in corrected if len(word) >= 4 and word in vocabulary]
    alternatives = [label for label in available if label not in suggestions and
                    any(word in label.casefold() for word in shared)][:3]
    return suggestions, alternatives


def stricter(*diets):
    return next((diet for diet in DIET_PRIORITY if diet in diets), None)


def estimate(store, destination, prep):
    pinned = (destination and destination.city == store.city and
              destination.latitude is not None and destination.longitude is not None)
    lat, lng = (destination.latitude, destination.longitude) if pinned else CENTRES[store.city]
    a = sin(radians(lat - store.lat) / 2) ** 2
    a += cos(radians(lat)) * cos(radians(store.lat)) * sin(radians(lng - store.lng) / 2) ** 2
    distance = 2 * 6371 * asin(sqrt(min(1, max(0, a))))
    travel = ceil(distance * 60 / 20)
    return ETA(prep_minutes=prep, travel_minutes=travel, minutes=prep + travel,
               distance_km=round(distance, 3), basis="saved_coordinates" if pinned else "city_centre")


def describe(store):
    return RestaurantInfo.model_validate(store, from_attributes=True)


def inspect_dish_policy(store, dish, *, diet, allergens, budget_paise, destination):
    """Evaluate one catalogue dish for an explicit effective member policy."""
    listed = sorted(a.label for a in dish.allergens)
    inferred = {"egg"} if dish.veg_type == "egg" else set()
    conflicts = []
    if diet and not dish.compatible_with_diet(diet):
        conflicts.append("DIET_CONFLICT")
    if set(allergens).intersection(inferred.union(listed)):
        conflicts.append("ALLERGEN_CONFLICT")
    if (dish.veg_type == "veg" and "egg" in listed) or (
        dish.jain_friendly and dish.veg_type != "veg"
    ):
        conflicts.append("CATALOGUE_CONFLICT")
    return DishInfo(
        inferred_allergens=sorted(inferred - set(listed)),
        within_budget=dish.price_paise <= budget_paise if budget_paise else None,
        dish_id=dish.id, name=dish.name, price_paise=dish.price_paise,
        rating=dish.rating, spice_level=dish.spice_level, veg_type=dish.veg_type,
        jain_friendly=dish.jain_friendly, listed_allergens=listed, conflicts=conflicts,
        compatible=not conflicts, available=store.is_open,
        eligible=store.is_open and not conflicts and bool(destination and destination.city == store.city),
        eta=estimate(store, destination, dish.prep_minutes),
    )


class Catalogue:
    def __init__(self, db, principal):
        self.db = db
        self.user = principal

    def load_profile(self, lock=False):
        # Profile edits use this same lock. Refresh previously loaded ORM state after waits.
        query = select(Profile).filter_by(user_id=self.user.id)
        if lock:
            query = query.with_for_update()
        self.profile = self.db.scalar(query.execution_options(populate_existing=True))
        address = self.db.scalar(select(Address).filter_by(
            user_id=self.user.id, is_default=True
        ).execution_options(populate_existing=True))
        self.destination = Destination(
            city=address.city, address=address.delivery_address,
            latitude=address.latitude, longitude=address.longitude,
        ) if address else None
        self.excluded = {entry.label for entry in self.profile.exclusions}

    def inspect_dish(self, store, dish, rules: Restrictions):
        cap = self.profile.budget_paise
        if rules.budget_paise:
            cap = min(cap, rules.budget_paise) if cap else rules.budget_paise
        return inspect_dish_policy(
            store, dish, diet=stricter(self.profile.diet, rules.diet),
            allergens=self.excluded.union(rules.allergens), budget_paise=cap,
            destination=self.destination,
        )

    def store(self, restaurant_id, lock=False):
        stmt = select(Restaurant).filter_by(id=restaurant_id)
        if lock:
            stmt = stmt.with_for_update(read=True)
        store = self.db.scalar(stmt.execution_options(populate_existing=True))
        if not store:
            raise CommerceError("RESTAURANT_NOT_FOUND", "Unknown restaurant.", 404)
        return store

    def restaurant_details(self, restaurant_id: str) -> RestaurantInfo:
        return describe(self.store(restaurant_id))

    def matches(self, filters, restaurant_id=None):
        self.load_profile()
        rules = Restrictions(diet=filters.diet, allergens=filters.allergens)
        q = select(Restaurant, Dish).join(Dish).options(selectinload(Dish.allergens))
        if restaurant_id:
            q = q.where(Restaurant.id == restaurant_id, Dish.rating >= filters.min_rating)
        else:
            city = filters.city or (self.destination.city if self.destination else None)
            if not city:
                raise CommerceError("CITY_REQUIRED", "Supply or save a delivery city.", 422)
            q = q.where(Restaurant.city.ilike(city.replace("%", "\\%").replace("_", "\\_"), escape="\\"),
                        Restaurant.rating >= filters.min_rating)
            for column, term in [(Restaurant.cuisine, filters.cuisine),
                                 (Restaurant.name, filters.restaurant_name)]:
                if term:
                    q = q.where(column.icontains(clean_query(term), autoescape=True))
        if filters.dish_name:
            q = q.where(Dish.name.icontains(clean_query(filters.dish_name), autoescape=True))
        unified = clean_query(getattr(filters, "q", None))
        if unified:
            q = q.where(or_(
                Restaurant.name.icontains(unified, autoescape=True),
                Restaurant.cuisine.icontains(unified, autoescape=True),
                Dish.name.icontains(unified, autoescape=True),
            ))
        if filters.is_open is not None:
            q = q.where(Restaurant.is_open == filters.is_open)
        if filters.pure_veg:
            # A vegetarian menu match alone does not make the whole restaurant pure veg.
            other = aliased(Dish)
            nonveg = select(other.id).where(
                other.restaurant_id == Restaurant.id, other.veg_type != "veg"
            ).correlate(Restaurant).exists()
            q = q.where(~nonveg)
        if filters.spice_level is not None:
            q = q.where(Dish.spice_level == filters.spice_level)
        if filters.min_spice_level is not None:
            q = q.where(Dish.spice_level >= filters.min_spice_level)
        if filters.jain_friendly is not None:
            q = q.where(Dish.jain_friendly == filters.jain_friendly)
        if filters.max_prep_minutes is not None:
            q = q.where(Dish.prep_minutes <= filters.max_prep_minutes)
        q = q.where(Dish.rating >= filters.min_dish_rating, Dish.price_paise >= filters.min_price_paise)
        if filters.max_price_paise is not None:
            q = q.where(Dish.price_paise <= filters.max_price_paise)
        for store, dish in self.db.execute(q):
            item = self.inspect_dish(store, dish, rules)
            if not item.compatible and not filters.include_incompatible:
                continue
            if filters.max_eta_minutes is not None and item.eta.minutes > filters.max_eta_minutes:
                continue
            yield store, item

    @staticmethod
    def dish_sort(dish, sort):
        value = {"relevance": -dish.rating, "rating": -dish.rating, "price": dish.price_paise,
                 "price_desc": -dish.price_paise,
                 "eta": dish.eta.minutes, "name": dish.name.casefold()}[sort]
        return not dish.eligible, value, dish.dish_id

    def search_restaurants(self, filters: Search) -> Results:
        matches = {}
        for store, dish in self.matches(filters):
            if store.id not in matches:
                matches[store.id] = Match(**describe(store).model_dump(), matching_dishes=[])
            matches[store.id].matching_dishes.append(dish)
        for match in matches.values():
            term = getattr(filters, "q", None)
            match.matching_dishes.sort(key=lambda d: (
                not d.eligible,
                0 if filters.sort == "relevance" and term and term.casefold() in d.name.casefold() else 1,
                self.dish_sort(d, filters.sort)[1:],
            ))

        def rank(match):
            best = match.matching_dishes[0]
            term = getattr(filters, "q", None)
            relevance = (0 if term and term.casefold() in match.name.casefold() else
                         1 if term and term.casefold() in match.cuisine.casefold() else
                         2 if term and any(term.casefold() in d.name.casefold() for d in match.matching_dishes) else 3)
            value = {"relevance": -match.rating, "rating": -match.rating, "price": best.price_paise,
                     "price_desc": -best.price_paise,
                     "eta": best.eta.minutes, "name": match.name.casefold()}[filters.sort]
            return not best.eligible, relevance if filters.sort == "relevance" else 0, value, match.id

        page = sorted(matches.values(), key=rank)[filters.offset:filters.offset + filters.limit]
        dish_count = sum(len(match.matching_dishes) for match in matches.values())
        return Results(restaurants=page, total=len(matches), matched_dishes=dish_count,
                       reason=None if page else "No matching restaurants on this page.")

    def catalogue_match_count(self, filters: ExploreSearch) -> int:
        terms = [getattr(filters, "q", None), filters.dish_name, filters.restaurant_name, filters.cuisine]
        if not any(terms):
            return 0
        city = filters.city or (self.destination.city if self.destination else None)
        if not city:
            return 0
        q = select(func.count(func.distinct(Restaurant.id))).select_from(Restaurant).join(Dish)
        q = q.where(
            Restaurant.city.ilike(city.replace("%", "\\%").replace("_", "\\_"), escape="\\"),
            Restaurant.rating >= filters.min_rating,
        )
        for column, term in [(Restaurant.cuisine, filters.cuisine), (Restaurant.name, filters.restaurant_name)]:
            if term:
                q = q.where(column.icontains(clean_query(term), autoescape=True))
        if filters.dish_name:
            q = q.where(Dish.name.icontains(clean_query(filters.dish_name), autoescape=True))
        if getattr(filters, "q", None):
            unified = clean_query(filters.q)
            q = q.where(or_(
                Restaurant.name.icontains(unified, autoescape=True),
                Restaurant.cuisine.icontains(unified, autoescape=True),
                Dish.name.icontains(unified, autoescape=True),
            ))
        if filters.is_open is not None:
            q = q.where(Restaurant.is_open == filters.is_open)
        if filters.pure_veg:
            other = aliased(Dish)
            nonveg = select(other.id).where(
                other.restaurant_id == Restaurant.id, other.veg_type != "veg"
            ).correlate(Restaurant).exists()
            q = q.where(~nonveg)
        return self.db.scalar(q) or 0

    def explore_restaurants(self, filters: ExploreSearch) -> ExploreResults:
        base = self.search_restaurants(filters)
        hidden = base.total or self.catalogue_match_count(filters)
        suggestions, alternatives = [], []
        term = filters.q or filters.dish_name or filters.restaurant_name
        if not base.total and term:
            broad = filters.model_copy(update={"q": None, "dish_name": None, "restaurant_name": None,
                                             "offset": 0, "limit": 100})
            candidates = self.search_restaurants(broad)
            labels = [dish.name for store in candidates.restaurants for dish in store.matching_dishes
                      if dish.eligible and dish.within_budget is not False]
            labels += [store.name for store in candidates.restaurants if any(
                dish.eligible and dish.within_budget is not False for dish in store.matching_dishes)]
            suggestions, alternatives = grounded_suggestions(term, labels)
        return ExploreResults(**base.model_dump(), matched_restaurants=hidden,
                              suggestions=suggestions, alternatives=alternatives)

    def get_menu(self, restaurant_id: str, filters: Menu) -> MenuView:
        store = self.restaurant_details(restaurant_id)
        dishes = [d for _, d in self.matches(filters, restaurant_id)]
        dishes.sort(key=lambda d: self.dish_sort(d, filters.sort))
        page = dishes[filters.offset:filters.offset + filters.limit]
        return MenuView(restaurant=store, dishes=page, total=len(dishes),
                        reason=None if page else "No matching dishes on this page.")
