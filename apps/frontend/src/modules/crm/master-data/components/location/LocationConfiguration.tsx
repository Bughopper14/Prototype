/** Indonesian Region 5-column editor: Province > City / Regency > District > Sub-District / Village > ZIP code. */
import {currentMasterData, MasterItemDialog, useMasterData} from '@/shared/master-data';
import type {MasterItem} from '@liugong/shared';
import {ChevronRight, MapPin, Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import {LOCATION_LEVELS, useLocationLevels} from '../../hooks/useLocationLevels';
import {LocationColumn} from './LocationColumn';
import {LocationCountryPicker} from './LocationCountryPicker';
import {LocationZipColumn} from './LocationZipColumn';

export function LocationConfiguration({embedded = false}: {embedded?: boolean} = {}) {
  const data = useMasterData();
  const [editing, setEditing] = useState<{key: string; item?: MasterItem; parent?: string} | null>(null);
  const [search, setSearch] = useState('');

  const {
    countries,
    country,
    levels,
    postalCodes,
    selectedCity,
    selectedVillage,
    childCounts,
    select,
    clearSelection,
    selectCountry,
    selectResolvedPath,
  } = useLocationLevels(data, {search});

  const selectedDistrict = levels.find(l => l.key === 'district')?.selected;

  const cityVillages = useMemo(() => {
    if (!selectedCity) return [];
    const districtIds = new Set(
      (data.district || []).filter(d => d.parentValue === selectedCity.value && d.active).map(d => d.value),
    );
    return (data.village || []).filter(v => v.active && !!v.parentValue && districtIds.has(v.parentValue));
  }, [data.district, data.village, selectedCity]);

  const breadcrumbs = levels
    .map(lvl => ({key: lvl.key, item: lvl.selected}))
    .filter((x): x is {key: (typeof LOCATION_LEVELS)[number]; item: MasterItem} => !!x.item);

  return (
    <div className="location-config">
      {!embedded && (
        <div className="location-config-toolbar">
          <div>
            <span className="location-eyebrow">
              <MapPin size={14} />
              INDONESIAN REGION
            </span>
            <h3>Indonesian Region</h3>
            <p>Province → City / Regency → District → Sub-District / Village → ZIP code. Used in every address field.</p>
          </div>
          <LocationCountryPicker
            countries={countries}
            country={country}
            onChange={selectCountry}
            onEdit={() => setEditing({key: 'country', item: country})}
            onAdd={() => setEditing({key: 'country'})}
          />
        </div>
      )}

      <div className="region-controls-bar">
        <div className="region-controls-left">
          <div className="master-search-box region-search-box">
            <Search size={15} />
            <input name="searchLocationLevels"
              type="search"
              aria-label="Search in all levels"
              placeholder="Search in all levels"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="region-trail-breadcrumb" role="navigation" aria-label="Selected region path">
            {breadcrumbs.map((b, i) => (
              <span key={b.key} className="region-trail-seg">
                {i > 0 && <ChevronRight size={13} className="region-trail-sep" aria-hidden="true" />}
                <button
                  type="button"
                  className={`region-trail-btn ${i === breadcrumbs.length - 1 ? 'current' : ''}`}
                  onClick={() => select(b.key, b.item.value)}
                >
                  {b.item.name}
                </button>
              </span>
            ))}
            {breadcrumbs.length > 0 && (
              <button type="button" className="region-trail-clear" onClick={clearSelection}>
                Clear
              </button>
            )}
          </div>
        </div>

        {embedded && countries.length > 1 && (
          <div className="region-controls-right">
            <LocationCountryPicker
              countries={countries}
              country={country}
              onChange={selectCountry}
              onEdit={() => setEditing({key: 'country', item: country})}
              onAdd={() => setEditing({key: 'country'})}
            />
          </div>
        )}
      </div>

      <div className="region-columns-grid">
        {levels.map(level => (
          <LocationColumn
            key={level.key}
            level={level}
            childCountMap={level.key === 'village' ? undefined : childCounts[level.key]}
            hasSearch={!!search.trim()}
            onSelect={value => select(level.key, value, {toggle: true})}
            onAdd={() => setEditing({key: level.key, parent: level.parent?.value})}
            onEdit={item => setEditing({key: level.key, item, parent: item.parentValue || level.parent?.value})}
          />
        ))}
        <LocationZipColumn
          items={postalCodes}
          cityVillages={cityVillages}
          selectedCity={selectedCity}
          selectedVillage={selectedVillage}
          hasSearch={!!search.trim()}
          onAdd={() => setEditing({key: 'postalCode', parent: selectedCity?.value})}
          onEdit={item => setEditing({key: 'postalCode', item, parent: item.parentValue || selectedCity?.value})}
        />
      </div>

      {editing && (
        <MasterItemDialog
          key={`${editing.key}:${editing.item?.value || 'new'}:${editing.parent || ''}:${selectedDistrict?.value || ''}:${selectedVillage?.value || ''}`}
          groupKey={editing.key}
          item={editing.item}
          parentValue={editing.parent}
          defaultDistrictId={editing.key === 'postalCode' ? selectedDistrict?.value : undefined}
          defaultVillageId={editing.key === 'postalCode' && !editing.item ? selectedVillage?.value : undefined}
          onClose={() => setEditing(null)}
          onSaved={item => {
            if (editing.key === 'country') selectCountry(item.value);
            else selectResolvedPath(currentMasterData(), editing.key, item);
          }}
        />
      )}
    </div>
  );
}
