import { RefObject } from "react";

export interface ReactGoogleAutocompleteProps {
  onPlaceSelected?: (
    places: google.maps.places.PlaceResult,
    ref: RefObject<HTMLInputElement>,
    autocompleteRef: RefObject<google.maps.places.Autocomplete>
  ) => void;
  onLoadFailed?: (error: Error | ErrorEvent) => void;
  inputAutocompleteValue?: string;
  options?: google.maps.places.AutocompleteOptions;
  libraries?: string[];
  apiKey?: string;
  language?: string;
  googleMapsScriptBaseUrl?: string;
  /** Use the Places API (New) (AutocompleteSuggestion and Place) instead of google.maps.places.Autocomplete */
  newPlacesApi?: boolean;
}

export interface ReactGoogleAutocompleteInputProps
  extends ReactGoogleAutocompleteProps,
    React.DetailedHTMLProps<
      React.HTMLAttributes<HTMLInputElement>,
      HTMLInputElement
    > {}

export default function ReactGoogleAutocomplete<T extends any>(
  props: ReactGoogleAutocompleteInputProps & T
): JSX.Element;

export function usePlacesWidget<T = null>(
  props: ReactGoogleAutocompleteProps
): {
  ref: RefObject<T>;
  autocompleteRef: RefObject<google.maps.places.Autocomplete>;
};
