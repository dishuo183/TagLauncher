import { useMemo, useSyncExternalStore } from "react";
import { splitHighlightSegments } from "../lib/searchHighlight";
import { getSearchPinyinScheme, subscribeSearchPinyinScheme } from "../lib/searchPinyin";

interface SearchHighlightTextProps {
  text: string;
  query: string;
  className?: string;
}

export function SearchHighlightText({ text, query, className }: SearchHighlightTextProps) {
  const scheme = useSyncExternalStore(subscribeSearchPinyinScheme, getSearchPinyinScheme, getSearchPinyinScheme);
  const segments = useMemo(
    () => (query ? splitHighlightSegments(text, query, scheme) : null),
    [text, query, scheme],
  );
  if (!segments) {
    return <span className={className}>{text}</span>;
  }
  return (
    <span className={className}>
      {segments.map((segment, index) =>
        segment.highlighted ? (
          <mark key={index} className="search-highlight">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </span>
  );
}
