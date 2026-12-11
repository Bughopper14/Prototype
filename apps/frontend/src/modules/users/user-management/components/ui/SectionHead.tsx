/** Heading of a section of the admin console, with optional badge, search input, and action button. */
import type {ReactNode} from 'react';

export interface SectionSearch {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}

export function SectionHead({
  icon,
  color,
  title,
  extra,
  search,
  action,
}: {
  icon: string;
  color: string;
  title: string;
  extra?: ReactNode;
  search?: SectionSearch;
  action?: ReactNode;
}) {
  return (
    <div className="um-section-head">
      <div className="um-section-title">
        <h5>
          <i className={`fas ${icon}`} style={{color}} />
          {title}
        </h5>
        {extra}
      </div>
      {(search || action) && (
        <div className="um-section-controls">
          {search && (
            <div className="um-search-wrap">
              <i className="fas fa-search um-search-icon" aria-hidden="true" />
              <input
                name="sectionSearch"
                type="text"
                className="um-search-input"
                value={search.value}
                onChange={e => search.onChange(e.target.value)}
                placeholder={search.placeholder}
                aria-label={search.placeholder}
              />
              {search.value && (
                <button
                  type="button"
                  className="um-search-clear"
                  onClick={() => search.onChange('')}
                  aria-label="Clear search"
                  title="Clear search"
                >
                  <i className="fas fa-times" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
