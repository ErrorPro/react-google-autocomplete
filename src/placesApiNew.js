// Stand-ins for google.maps.places.Autocomplete, AutocompleteService and PlacesService that run on
// the Places API (New): AutocompleteSuggestion and Place. Used when `newPlacesApi` is set.
// Google Cloud projects created since March 2025 can't enable the legacy Places API, so on their
// keys the legacy classes fail with LegacyApiNotActivatedMapError.

const loadPlaces = () =>
  google.maps.importLibrary
    ? google.maps.importLibrary("places")
    : Promise.resolve(google.maps.places);

// ---- legacy request options -> AutocompleteRequest ----

// the legacy "address" type is the street-level types; "geocode" and "establishment" have no equivalent
const addressTypes = ["street_address", "premise", "subpremise", "route"];

const toPrimaryTypes = (types) => {
  if (types.some((t) => t === "geocode" || t === "establishment")) return;
  const primary = [];
  types.forEach((t) =>
    (t === "address" ? addressTypes : [t]).forEach((p) => {
      if (primary.indexOf(p) < 0) primary.push(p);
    })
  );
  return primary.slice(0, 5);
};

// AutocompleteSuggestion throws on keys it doesn't know, where the legacy API ignored them
const passedThrough = [
  "language",
  "region",
  "locationBias",
  "locationRestriction",
  "origin",
  "includedPrimaryTypes",
  "includedRegionCodes",
  "inputOffset",
];

export const toAutocompleteRequest = (options = {}, language) => {
  const { componentRestrictions, types, location, radius, bounds, strictBounds, offset } =
    options;
  const request = language ? { language } : {};
  passedThrough.forEach((key) => {
    if (options[key] !== undefined) request[key] = options[key];
  });
  if (componentRestrictions && componentRestrictions.country)
    request.includedRegionCodes = [].concat(componentRestrictions.country);
  if (types && types.length) {
    const primary = toPrimaryTypes(types);
    if (primary) request.includedPrimaryTypes = primary;
  }
  if (bounds && strictBounds && !request.locationRestriction)
    request.locationRestriction = bounds;
  else if (!request.locationBias && location && radius != null)
    request.locationBias = { center: location, radius };
  else if (!request.locationBias && bounds) request.locationBias = bounds;
  if (offset != null) request.inputOffset = offset;
  return request;
};

// ---- PlacePrediction -> legacy AutocompletePrediction ----

const toSubstrings = (ranges = []) =>
  ranges.map((r) => ({ offset: r.startOffset, length: r.endOffset - r.startOffset }));

export const toAutocompletePrediction = (p) => {
  const main = p.mainText || p.text;
  const secondary = p.secondaryText;
  let offset = 0;
  return {
    description: p.text.text,
    place_id: p.placeId,
    types: p.types || [],
    matched_substrings: toSubstrings(p.text.matches),
    structured_formatting: {
      main_text: main.text,
      main_text_matched_substrings: toSubstrings(main.matches),
      secondary_text: secondary ? secondary.text : "",
    },
    // the legacy API split the description on ", "
    terms: p.text.text.split(", ").map((value) => {
      const term = { offset, value };
      offset += value.length + 2;
      return term;
    }),
    ...(p.distanceMeters != null ? { distance_meters: p.distanceMeters } : {}),
  };
};

// ---- legacy fields and PlaceResult ----

// legacy PlaceResult field -> Place field
const fieldNames = {
  place_id: "id",
  name: "displayName",
  formatted_address: "formattedAddress",
  adr_address: "adrFormatAddress",
  vicinity: "shortFormattedAddress",
  geometry: "location",
  "geometry.location": "location",
  "geometry.viewport": "viewport",
  address_components: "addressComponents",
  url: "googleMapsURI",
  website: "websiteURI",
  international_phone_number: "internationalPhoneNumber",
  formatted_phone_number: "nationalPhoneNumber",
  user_ratings_total: "userRatingCount",
  utc_offset: "utcOffsetMinutes",
  utc_offset_minutes: "utcOffsetMinutes",
  business_status: "businessStatus",
  price_level: "priceLevel",
  opening_hours: "regularOpeningHours",
  secondary_opening_hours: "regularSecondaryOpeningHours",
  photo: "photos",
  review: "reviews",
  plus_code: "plusCode",
  icon: "svgIconMaskURI",
  icon_mask_base_uri: "svgIconMaskURI",
  icon_background_color: "iconBackgroundColor",
  editorial_summary: "editorialSummary",
  wheelchair_accessible_entrance: "accessibilityOptions",
};

// what the legacy "ALL" field stands for
const allFields = [
  "place_id",
  "name",
  "formatted_address",
  "adr_address",
  "vicinity",
  "geometry",
  "address_components",
  "types",
  "url",
  "website",
  "international_phone_number",
  "formatted_phone_number",
  "rating",
  "user_ratings_total",
  "utc_offset_minutes",
  "business_status",
  "price_level",
  "opening_hours",
  "photos",
  "reviews",
  "plus_code",
  "icon_mask_base_uri",
  "icon_background_color",
  "editorial_summary",
  "wheelchair_accessible_entrance",
];

const legacyFields = (fields) =>
  fields.indexOf("ALL") >= 0 ? allFields : fields;

const toPlaceFields = (fields) => {
  const names = [];
  legacyFields(fields).forEach((f) => {
    const name = fieldNames[f] || f;
    if (names.indexOf(name) < 0) names.push(name);
  });
  if (legacyFields(fields).indexOf("geometry") >= 0 && names.indexOf("viewport") < 0)
    names.push("viewport");
  return names;
};

const toPlaceResult = (place, fields) => {
  const result = {};
  legacyFields(fields).forEach((field) => {
    const value = place[fieldNames[field] || field];
    if (value === undefined || value === null) return;
    if (field === "geometry")
      result.geometry = { location: value, ...(place.viewport ? { viewport: place.viewport } : {}) };
    else if (field === "geometry.location")
      result.geometry = { ...result.geometry, location: value };
    else if (field === "geometry.viewport")
      result.geometry = { ...result.geometry, viewport: value };
    else if (field === "address_components")
      result.address_components = value.map((c) => ({
        long_name: c.longText || "",
        short_name: c.shortText || "",
        types: c.types,
      }));
    else if (field === "wheelchair_accessible_entrance")
      result.wheelchair_accessible_entrance = value.hasWheelchairAccessibleEntrance;
    else result[field] = value;
  });
  return result;
};

// ---- the widget ----

// Google's widget brought its own styles for these class names. These are close to them and go
// first in <head>, so the page's own .pac-* rules still win.
const marker =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23999' d='M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z'/%3E%3C/svg%3E\")";
const styles = `.pac-container{background:#fff;position:absolute;z-index:1000;border-top:1px solid #d9d9d9;border-radius:2px;box-shadow:0 2px 6px rgba(0,0,0,.3);box-sizing:border-box;font-family:Arial,sans-serif;overflow:hidden}
.rga-attribution:after{content:"Google Maps";display:block;padding:2px 6px;text-align:right;font-size:11px;color:#5e5e5e}
.pac-item{cursor:default;padding:0 4px;line-height:30px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-top:1px solid #e6e6e6;font-size:11px;color:#515151}
.pac-item:first-child{border-top:0}
.pac-item:hover{background:#fafafa}
.pac-item-selected,.pac-item-selected:hover{background:#ebf2fe}
.pac-item-query{font-size:13px;padding-right:3px;color:#000}
.pac-matched{font-weight:700}
.pac-icon{display:inline-block;width:15px;height:20px;margin:6px 7px 0 0;vertical-align:top;background:no-repeat center/15px}
.pac-icon-marker{background-image:${marker}}`;

const injectStyles = () => {
  if (document.querySelector("style[data-react-google-autocomplete]")) return;
  const style = document.createElement("style");
  style.setAttribute("data-react-google-autocomplete", "");
  style.textContent = styles;
  document.head.insertBefore(style, document.head.firstChild);
};

const span = (className, text = "") => {
  const el = document.createElement("span");
  if (className) el.className = className;
  el.textContent = text;
  return el;
};

// the main text, with the parts that match the input in .pac-matched
const query = (text, matches = []) => {
  const el = span("pac-item-query");
  let at = 0;
  matches
    .slice()
    .sort((a, b) => a.startOffset - b.startOffset)
    .forEach(({ startOffset, endOffset }) => {
      if (startOffset < at) return;
      if (startOffset > at) el.append(text.slice(at, startOffset));
      el.append(span("pac-matched", text.slice(startOffset, endOffset)));
      at = endOffset;
    });
  if (at < text.length) el.append(text.slice(at));
  return el;
};

const DEBOUNCE = 200;
let widgets = 0;

// Attaches to an input like google.maps.places.Autocomplete: shows suggestions in a .pac-container
// list under it and fires "place_changed" when one is chosen.
export class Autocomplete {
  constructor(input, options = {}, language) {
    this.input = input;
    this.options = { ...options };
    this.language = language;
    this.listeners = [];
    this.cleanup = [];
    this.suggestions = [];
    this.highlighted = -1;
    this.typed = "";
    this.latest = 0;
    this.selection = 0;
    this.token = null;
    this.id = `react-google-autocomplete-${++widgets}`;

    injectStyles();
    const container = (this.container = document.createElement("div"));
    // not .pac-logo: Google's own stylesheet, when the page loads it, puts its logo image there
    container.className = "pac-container rga-attribution";
    container.id = this.id;
    container.setAttribute("role", "listbox");
    container.style.display = "none";
    document.body.appendChild(container);

    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", this.id);

    this.on(input, "input", () => this.onInput());
    this.on(input, "keydown", (e) => this.onKeyDown(e));
    this.on(input, "focus", () => {
      // the value changed while the input was away, e.g. reset by the app
      if (input.value !== this.typed) this.suggestions = [];
      this.render();
    });
    this.on(input, "blur", () => {
      this.highlighted = -1;
      this.render();
    });
    // mousedown, not click, so the input keeps the focus
    this.on(container, "mousedown", (e) => {
      e.preventDefault();
      const item = e.target.closest && e.target.closest(".pac-item");
      if (item) this.select(Number(item.getAttribute("data-index")));
    });
    this.position = this.position.bind(this);
    this.on(window, "resize", this.position);
    this.on(window, "scroll", this.position, true);
  }

  getPlace() {
    return this.place;
  }
  getFields() {
    return this.options.fields;
  }
  getBounds() {
    return this.options.bounds;
  }
  setBounds(bounds) {
    this.options = { ...this.options, bounds };
  }
  setComponentRestrictions(componentRestrictions) {
    this.options = { ...this.options, componentRestrictions };
  }
  setFields(fields) {
    this.options = { ...this.options, fields };
  }
  setTypes(types) {
    this.options = { ...this.options, types };
  }
  setOptions(options) {
    this.options = { ...this.options, ...options };
  }

  // only "place_changed" is fired
  addListener(event, handler) {
    if (event !== "place_changed") return { remove() {} };
    this.listeners.push(handler);
    return {
      remove: () => {
        this.listeners = this.listeners.filter((l) => l !== handler);
      },
    };
  }
  unbindAll() {
    this.listeners = [];
  }

  // removes the list and the input's listeners
  destroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
    this.cleanup.forEach((off) => off());
    this.listeners = [];
    if (this.container.parentNode) this.container.parentNode.removeChild(this.container);
    this.input.setAttribute("aria-expanded", "false");
  }

  on(target, type, handler, capture = false) {
    target.addEventListener(type, handler, capture);
    this.cleanup.push(() => target.removeEventListener(type, handler, capture));
  }

  emit(place) {
    this.place = place;
    this.listeners.forEach((listener) => listener());
  }

  onInput() {
    this.typed = this.input.value;
    this.highlighted = -1;
    clearTimeout(this.timer);
    if (!this.typed.trim()) return this.clear();
    this.timer = setTimeout(() => this.fetch(this.typed), DEBOUNCE);
  }

  onKeyDown(e) {
    const count = this.suggestions.length;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && count) {
      e.preventDefault();
      // -1 is the text as typed; the input shows the highlighted suggestion, as in Google's widget
      const step = e.key === "ArrowDown" ? 1 : -1;
      this.highlighted = ((this.highlighted + 1 + step + count + 1) % (count + 1)) - 1;
      this.input.value =
        this.highlighted < 0 ? this.typed : this.suggestions[this.highlighted].text.text;
      this.render();
    } else if (e.key === "Enter") {
      if (this.highlighted >= 0) {
        e.preventDefault();
        this.select(this.highlighted);
      } else if (this.input.value.trim() && this.input.value !== this.chosen) {
        // Google's widget reports text that wasn't picked from the list as a place with only a name
        this.clear();
        this.chosen = this.input.value;
        this.selection++;
        this.emit({ name: this.input.value });
      }
    } else if (e.key === "Tab" && this.highlighted >= 0) {
      this.select(this.highlighted);
    } else if (e.key === "Escape" && count) {
      this.input.value = this.typed;
      this.clear();
    }
  }

  clear() {
    this.latest++;
    clearTimeout(this.timer);
    this.suggestions = [];
    this.highlighted = -1;
    this.render();
  }

  fetch(input) {
    const id = ++this.latest;
    const { fields, ...options } = this.options;
    loadPlaces()
      .then((places) => {
        // one session token per search, ended by the details request
        if (!this.token) this.token = new places.AutocompleteSessionToken();
        return places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          ...toAutocompleteRequest(options, this.language),
          input,
          sessionToken: this.token,
        });
      })
      .then(({ suggestions }) => {
        if (id !== this.latest || this.destroyed) return;
        this.suggestions = suggestions
          .map((s) => s.placePrediction)
          .filter(Boolean);
        this.highlighted = -1;
        this.render();
      })
      .catch((error) => {
        if (id !== this.latest || this.destroyed) return;
        console.error("react-google-autocomplete: autocomplete request failed", error);
        this.clear();
      });
  }

  select(index) {
    const prediction = this.suggestions[index];
    if (!prediction) return;
    this.input.value = this.typed = this.chosen = prediction.text.text;
    this.clear();
    // the prediction keeps the session's token, so fetching its place ends the session
    this.token = null;
    const id = ++this.selection;
    const fields = this.options.fields || [];
    const place = prediction.toPlace();
    place
      .fetchFields({ fields: toPlaceFields(fields) })
      .then(
        () => toPlaceResult(place, fields),
        (error) => {
          console.error("react-google-autocomplete: place details request failed", error);
          return { name: prediction.text.text };
        }
      )
      .then((result) => {
        if (id === this.selection && !this.destroyed) this.emit(result);
      });
  }

  render() {
    const { container, input } = this;
    container.textContent = "";
    this.suggestions.forEach((p, i) => {
      const item = document.createElement("div");
      item.className = i === this.highlighted ? "pac-item pac-item-selected" : "pac-item";
      item.id = `${this.id}-${i}`;
      item.setAttribute("data-index", String(i));
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(i === this.highlighted));
      const main = p.mainText || p.text;
      item.append(
        span("pac-icon pac-icon-marker"),
        query(main.text, main.matches),
        span("", p.secondaryText ? p.secondaryText.text : "")
      );
      container.append(item);
    });
    const open = this.suggestions.length > 0 && document.activeElement === input;
    container.style.display = open ? "" : "none";
    input.setAttribute("aria-expanded", String(open));
    if (this.highlighted >= 0)
      input.setAttribute("aria-activedescendant", `${this.id}-${this.highlighted}`);
    else input.removeAttribute("aria-activedescendant");
    if (open) this.position();
  }

  position() {
    if (this.container.style.display === "none") return;
    const rect = this.input.getBoundingClientRect();
    this.container.style.left = `${rect.left + window.pageXOffset}px`;
    this.container.style.top = `${rect.bottom + window.pageYOffset}px`;
    this.container.style.width = `${rect.width}px`;
  }
}

// ---- AutocompleteService and PlacesService ----

const basicFields = ["place_id", "formatted_address", "geometry", "address_components"];

export const createServices = (language) => {
  let token = null;
  // predictions of the current session, so getDetails can end it through the prediction
  let shown = {};
  const endSession = () => {
    token = null;
    shown = {};
  };

  const predict = ({ input, sessionToken, ...request }, callback) =>
    loadPlaces()
      .then((places) => {
        if (!sessionToken && !token) token = new places.AutocompleteSessionToken();
        return places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          ...toAutocompleteRequest(request, language),
          input,
          sessionToken: sessionToken || token,
        });
      })
      .then(({ suggestions }) => {
        const found = suggestions.map((s) => s.placePrediction).filter(Boolean);
        found.forEach((p) => (shown[p.placeId] = p));
        const predictions = found.map(toAutocompletePrediction);
        if (callback)
          callback(predictions.length ? predictions : null, predictions.length ? "OK" : "ZERO_RESULTS");
        return { predictions };
      })
      .catch((error) => {
        console.error("react-google-autocomplete: autocomplete request failed", error);
        if (callback) callback(null, "UNKNOWN_ERROR");
        return { predictions: [] };
      });

  const autocompleteService = {
    getPlacePredictions: predict,
    // the Places API (New) has no separate query predictions; these are place predictions
    getQueryPredictions: predict,
  };

  const placesService = {
    getDetails({ placeId, fields = basicFields, language: requested }, callback) {
      const prediction = shown[placeId];
      // made before the session ends, so the place keeps the session's token
      const fromPrediction = prediction && prediction.toPlace();
      if (prediction) endSession();
      loadPlaces()
        .then((places) => {
          const lang = requested || language;
          const place =
            fromPrediction ||
            new places.Place({ id: placeId, ...(lang ? { requestedLanguage: lang } : {}) });
          return place.fetchFields({ fields: toPlaceFields(fields) }).then(() => place);
        })
        .then(
          (place) => callback(toPlaceResult(place, fields), "OK"),
          (error) => {
            console.error("react-google-autocomplete: place details request failed", error);
            callback(null, "UNKNOWN_ERROR");
          }
        );
    },
  };

  return { autocompleteService, placesService, endSession };
};
