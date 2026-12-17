import {ChevronDown, ChevronRight, Search} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useClickOutside, useExclusivePopover} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';
import {getInitials} from './table-helpers';

export type UsersData = {
  users: {id: number; username: string; fullName: string | null; deptId: number | null; departmentName: string | null; departmentCode: string | null; roleName?: string | null}[];
  departments: {id: number; code: string; name: string}[];
};

/** The user and team filter of the application list: a popover with departments and their users. `selected` are the chosen user ids. */
export function UserTeamFilter({
  rows,
  usersData,
  selected: selectedUserIds,
  onChange,
}: {
  rows: any[];
  usersData: UsersData;
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const [userPopoverOpen, setUserPopoverOpen] = useState(false);
  const [tempUserIds, setTempUserIds] = useState<Set<number>>(new Set());
  const [userSearch, setUserSearch] = useState('');
  const [expandedTeams, setExpandedTeams] = useState<Set<string>>(new Set());
  const userPopoverRef = useRef<HTMLDivElement>(null);
  const popoverPanelRef = useRef<HTMLDivElement>(null);
  const popoverStyle = useViewportPopoverPosition(userPopoverOpen, userPopoverRef, popoverPanelRef, {
    fallbackWidth: 330,
    fallbackHeight: 380,
    minHeight: 200,
  });
  useClickOutside(userPopoverRef, () => setUserPopoverOpen(false), userPopoverOpen);
  useEscapeKey(() => setUserPopoverOpen(false), userPopoverOpen);
  useExclusivePopover(userPopoverOpen, () => setUserPopoverOpen(false));

  // Types for User & Team Filter
  type UserFilterItem = {
    id: number;
    name: string;
    username: string;
    initials: string;
    roleTag: string;
  };

  type SubTeamGroup = {
    code: string;
    name: string;
    badgeClass: string;
    users: UserFilterItem[];
  };

  type TeamGroup = {
    code: string;
    badgeCode?: string;
    name: string;
    badgeClass: string;
    users: UserFilterItem[];
    subTeams?: SubTeamGroup[];
  };

  // Build teams list containing only users who have created applications
  const teamsList = useMemo<TeamGroup[]>(() => {
    // 1. Gather all marketing PIC users who have created at least one application
    const activePicMap = new Map<number, {
      id: number;
      name: string;
      username: string;
      initials: string;
      roleTag: string;
      deptId: number | null;
      departmentCode: string;
      departmentName: string;
    }>();

    for (const r of rows) {
      const picId = Number(r.mkt_pic_id || r.mktPicId);
      if (!picId || isNaN(picId) || activePicMap.has(picId)) continue;

      const u = usersData.users.find(user => user.id === picId);
      const displayName = u?.fullName || r.mkt_pic_name || u?.username || r.mkt_pic_username || `User #${picId}`;
      const username = u?.username || r.mkt_pic_username || `user${picId}`;
      const deptCode = (u?.departmentCode || r.mkt_pic_dept_code || 'OTHER').toUpperCase();
      const deptName = u?.departmentName || r.mkt_pic_dept_name || deptCode;
      const roleTag = (u as any)?.roleName || (deptCode === 'MARKETING' || deptCode === 'MKT' ? 'PIC marketing' : deptName);

      activePicMap.set(picId, {
        id: picId,
        name: displayName,
        username,
        initials: getInitials(displayName, picId),
        roleTag,
        deptId: u?.deptId ?? (r.mkt_pic_dept_id ? Number(r.mkt_pic_dept_id) : null),
        departmentCode: deptCode,
        departmentName: deptName,
      });
    }

    // 2. Group the active PICs by their department
    const deptMap = new Map<string, {
      code: string;
      badgeCode: string;
      name: string;
      badgeClass: string;
      users: UserFilterItem[];
    }>();

    for (const user of activePicMap.values()) {
      const code = user.departmentCode || 'OTHER';
      const officialDept = usersData.departments?.find(
        d => (d.code || '').toUpperCase() === code || (user.deptId && d.id === user.deptId)
      );
      const name = officialDept?.name || user.departmentName || code;

      let badgeClass = 'other';
      const c = code.toUpperCase();
      if (c === 'MKT' || c === 'MARKETING') badgeClass = 'mkt';
      else if (c === 'BS' || c === 'BP' || c.includes('SUPPORT') || c.includes('PARTNER')) badgeClass = 'bs';
      else if (c === 'CA' || c.includes('ANALYST')) badgeClass = 'ca';
      else if (c.startsWith('LEGAL')) badgeClass = 'legal';
      else if (c === 'MGT' || c === 'RISK_MGT' || c.includes('MANAGEMENT') || c.includes('DIR')) badgeClass = 'mgt';

      const badgeCode = (c === 'MARKETING' || c === 'MKT') ? 'MKT' : (officialDept?.code || code);

      if (!deptMap.has(code)) {
        deptMap.set(code, {
          code: officialDept?.code || user.departmentCode,
          badgeCode,
          name,
          badgeClass,
          users: [],
        });
      }

      deptMap.get(code)!.users.push({
        id: user.id,
        name: user.name,
        username: user.username,
        initials: user.initials,
        roleTag: user.roleTag,
      });
    }

    // 3. Sort departments: MARKETING first, then BP/BS, CA, DS, etc., or alphabetically
    const deptOrder: Record<string, number> = {
      MARKETING: 1,
      MKT: 1,
      BP: 2,
      BS: 2,
      CA: 3,
      DS: 4,
    };

    const result: TeamGroup[] = Array.from(deptMap.values())
      .sort((a, b) => {
        const orderA = deptOrder[a.code.toUpperCase()] ?? 99;
        const orderB = deptOrder[b.code.toUpperCase()] ?? 99;
        if (orderA !== orderB) return orderA - orderB;
        return a.name.localeCompare(b.name);
      })
      .map(dept => ({
        code: dept.code,
        badgeCode: dept.badgeCode,
        name: dept.name,
        badgeClass: dept.badgeClass,
        users: dept.users.sort((u1, u2) => u1.name.localeCompare(u2.name)),
      }));

    return result;
  }, [usersData.users, usersData.departments, rows]);

  const displayedTeams = useMemo<TeamGroup[]>(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return teamsList;
    return teamsList
      .map(team => {
        const teamMatches = team.name.toLowerCase().includes(q) || team.code.toLowerCase().includes(q);

        if (team.subTeams && team.subTeams.length > 0) {
          if (teamMatches) return team;
          const filteredSubTeams = team.subTeams
            .map(sub => {
              const subMatches = sub.name.toLowerCase().includes(q) || sub.code.toLowerCase().includes(q);
              const filteredUsers = sub.users.filter(
                u => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
              );
              if (subMatches) return sub;
              if (filteredUsers.length > 0) {
                return { ...sub, users: filteredUsers };
              }
              return null;
            })
            .filter((s): s is SubTeamGroup => Boolean(s));

          if (filteredSubTeams.length > 0) {
            return {
              ...team,
              subTeams: filteredSubTeams,
              users: filteredSubTeams.flatMap(s => s.users),
            };
          }
          return null;
        }

        const filteredUsers = team.users.filter(
          u => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
        );
        if (teamMatches) return team;
        if (filteredUsers.length > 0) {
          return { ...team, users: filteredUsers };
        }
        return null;
      })
      .filter((t): t is TeamGroup => Boolean(t));
  }, [teamsList, userSearch]);

  useEffect(() => {
    if (userSearch.trim()) {
      const keysToExpand = new Set<string>();
      for (const t of displayedTeams) {
        keysToExpand.add(t.code);
        if (t.subTeams) {
          for (const s of t.subTeams) {
            keysToExpand.add(`${t.code}:${s.code}`);
          }
        }
      }
      setExpandedTeams(keysToExpand);
    }
  }, [userSearch, displayedTeams]);

  // User Filter Handlers
  const openUserPopover = () => {
    setTempUserIds(new Set(selectedUserIds));
    setUserSearch('');
    setExpandedTeams(new Set());
    setUserPopoverOpen(prev => !prev);
  };

  const toggleExpandTeam = (teamCode: string) => {
    setExpandedTeams(prev => {
      const next = new Set(prev);
      if (next.has(teamCode)) next.delete(teamCode);
      else next.add(teamCode);
      return next;
    });
  };

  const toggleTeamUsers = (teamCode: string) => {
    const team = teamsList.find(t => t.code === teamCode);
    if (!team || !team.users.length) return;
    const teamIds = team.users.map(u => u.id);
    const allChecked = teamIds.every(id => tempUserIds.has(id));

    setTempUserIds(prev => {
      const next = new Set(prev);
      if (allChecked) {
        for (const id of teamIds) next.delete(id);
      } else {
        for (const id of teamIds) next.add(id);
      }
      onChange(Array.from(next));
      return next;
    });
  };

  const toggleSubTeamUsers = (users: { id: number }[]) => {
    if (!users.length) return;
    const subIds = users.map(u => u.id);
    const allChecked = subIds.every(id => tempUserIds.has(id));

    setTempUserIds(prev => {
      const next = new Set(prev);
      if (allChecked) {
        for (const id of subIds) next.delete(id);
      } else {
        for (const id of subIds) next.add(id);
      }
      onChange(Array.from(next));
      return next;
    });
  };

  const toggleTempUser = (userId: number) => {
    setTempUserIds(prev => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      onChange(Array.from(next));
      return next;
    });
  };

  const handleClearUserFilter = () => {
    setTempUserIds(new Set());
    onChange([]);
  };

  const handleApplyUserFilter = () => {
    onChange(Array.from(tempUserIds));
    setUserPopoverOpen(false);
  };

  const userButtonLabel = useMemo(() => {
    if (selectedUserIds.length === 0) return 'User: All';
    if (selectedUserIds.length === 1) {
      const id = selectedUserIds[0];
      for (const team of teamsList) {
        const u = team.users.find(x => x.id === id);
        if (u) return `User: ${u.name}`;
      }
      return `User: #${id}`;
    }
    for (const team of teamsList) {
      const teamIds = team.users.map(u => u.id);
      if (
        teamIds.length > 0 &&
        teamIds.length === selectedUserIds.length &&
        teamIds.every(id => selectedUserIds.includes(id))
      ) {
        return `User: ${team.name}`;
      }
    }
    return `User: ${selectedUserIds.length} selected`;
  }, [selectedUserIds, teamsList]);

  return (
    <div className="app-table-select-wrapper" ref={userPopoverRef}>
      <button
        type="button"
        className={`app-table-filter-select ${selectedUserIds.length > 0 ? 'is-active' : ''}`}
        onClick={openUserPopover}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          textAlign: 'left',
        }}
      >
        <span>{userButtonLabel}</span>
      </button>

      {userPopoverOpen && (
        <div ref={popoverPanelRef} className="app-user-dropdown-popover" style={popoverStyle}>
          {/* Search */}
          <div className="app-user-search">
            <Search size={13} className="app-user-search-icon" />
            <input name="userTeamSearch" aria-label="Search user or team"
              type="text"
              placeholder="Search user or team..."
              value={userSearch}
              onChange={e => setUserSearch(e.target.value)}
              autoFocus
            />
          </div>

          {/* Subheader */}
          <div className="app-user-popover-subheader">
            <span className="app-user-header-title">TEAMS</span>
            <span className="app-user-header-hint">PIC or current approver</span>
          </div>

          {/* Teams & Users Tree */}
          <div className="app-user-teams-tree">
            {displayedTeams.map(team => {
              const isExpanded = expandedTeams.has(team.code);
              const teamUserIds = team.users.map(u => u.id);
              const checkedCount = teamUserIds.filter(id => tempUserIds.has(id)).length;
              const isAllChecked = teamUserIds.length > 0 && checkedCount === teamUserIds.length;
              const isSomeChecked = checkedCount > 0 && checkedCount < teamUserIds.length;
              const hasSubTeams = Boolean(team.subTeams && team.subTeams.length > 0);

              return (
                <div key={team.code} className="app-team-group">
                  <div
                    className="app-team-row"
                    onClick={() => toggleExpandTeam(team.code)}
                  >
                    <span
                      className="app-team-chevron"
                      onClick={e => {
                        e.stopPropagation();
                        toggleExpandTeam(team.code);
                      }}
                    >
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                    <input name={`team-${team.code}`} aria-label={`Select all users in ${team.name || team.code}`}
                      type="checkbox"
                      className="app-table-checkbox"
                      checked={isAllChecked}
                      ref={el => {
                        if (el) el.indeterminate = isSomeChecked;
                      }}
                      onChange={() => toggleTeamUsers(team.code)}
                      onClick={e => e.stopPropagation()}
                      style={{margin: 0}}
                    />
                    <span className={`app-team-badge app-team-badge--${team.badgeClass}`}>
                      {team.badgeCode || team.code}
                    </span>
                    <span className="app-team-name">{team.name}</span>
                  </div>

                  {/* Indented children */}
                  {isExpanded && (
                    hasSubTeams ? (
                      <div className="app-subteams-list">
                        {team.subTeams!.map(subTeam => {
                          const subKey = `${team.code}:${subTeam.code}`;
                          const isSubExpanded = expandedTeams.has(subKey);
                          const subUserIds = subTeam.users.map(u => u.id);
                          const subCheckedCount = subUserIds.filter(id => tempUserIds.has(id)).length;
                          const isAllSubChecked = subUserIds.length > 0 && subCheckedCount === subUserIds.length;
                          const isSomeSubChecked = subCheckedCount > 0 && subCheckedCount < subUserIds.length;

                          return (
                            <div key={subTeam.code} className="app-subteam-group">
                              <div
                                className="app-subteam-row"
                                onClick={() => toggleExpandTeam(subKey)}
                              >
                                <span
                                  className="app-team-chevron"
                                  onClick={e => {
                                    e.stopPropagation();
                                    toggleExpandTeam(subKey);
                                  }}
                                >
                                  {isSubExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                </span>
                                <input name={`subTeam-${subTeam.code}`} aria-label={`Select all users in ${subTeam.name || subTeam.code}`}
                                  type="checkbox"
                                  className="app-table-checkbox"
                                  checked={isAllSubChecked}
                                  ref={el => {
                                    if (el) el.indeterminate = isSomeSubChecked;
                                  }}
                                  onChange={() => toggleSubTeamUsers(subTeam.users)}
                                  onClick={e => e.stopPropagation()}
                                  style={{margin: 0}}
                                />
                                <span className="app-team-badge app-team-badge--other">
                                  {subTeam.code}
                                </span>
                                <span className="app-subteam-name">{subTeam.name}</span>
                              </div>

                              {/* Indented users of child department */}
                              {isSubExpanded && (
                                <div className="app-user-children app-subuser-children">
                                  {subTeam.users.map(u => {
                                    const isChecked = tempUserIds.has(u.id);
                                    return (
                                      <div
                                        key={u.id}
                                        className={`app-user-item app-subuser-item ${isChecked ? 'checked' : ''}`}
                                        onClick={() => toggleTempUser(u.id)}
                                      >
                                        <div className="app-user-left">
                                          <input name={`user-${u.id}`} aria-label={`Select ${u.name}`}
                                            type="checkbox"
                                            className="app-table-checkbox"
                                            checked={isChecked}
                                            onChange={() => {}}
                                            style={{margin: 0}}
                                          />
                                          <span className="app-user-avatar">{u.initials}</span>
                                          <span className="app-user-name">{u.name}</span>
                                        </div>
                                        <span className="app-user-tag">{u.roleTag}</span>
                                      </div>
                                    );
                                  })}
                                  {!subTeam.users.length && (
                                    <div style={{fontSize: '11px', color: '#94a3b8', padding: '4px 44px'}}>
                                      No users in this department
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="app-user-children">
                        {team.users.map(u => {
                          const isChecked = tempUserIds.has(u.id);
                          return (
                            <div
                              key={u.id}
                              className={`app-user-item ${isChecked ? 'checked' : ''}`}
                              onClick={() => toggleTempUser(u.id)}
                            >
                              <div className="app-user-left">
                                <input name={`user-${u.id}`} aria-label={`Select ${u.name}`}
                                  type="checkbox"
                                  className="app-table-checkbox"
                                  checked={isChecked}
                                  onChange={() => {}}
                                  style={{margin: 0}}
                                />
                                <span className="app-user-avatar">{u.initials}</span>
                                <span className="app-user-name">{u.name}</span>
                              </div>
                              <span className="app-user-tag">{u.roleTag}</span>
                            </div>
                          );
                        })}
                        {!team.users.length && (
                          <div style={{fontSize: '11px', color: '#94a3b8', padding: '4px 32px'}}>
                            No users in this team
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              );
            })}
            {!displayedTeams.length && (
              <div style={{fontSize: '11px', color: '#94a3b8', padding: '12px 0', textAlign: 'center'}}>
                No users or teams found
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="app-user-popover-footer">
            <span className="app-user-count">
              {tempUserIds.size === 1
                ? '1 user selected'
                : `${tempUserIds.size} users selected`}
            </span>
            <div className="app-user-actions">
              <button
                type="button"
                className="app-user-clear-btn"
                onClick={handleClearUserFilter}
              >
                Clear
              </button>
              <button
                type="button"
                className="app-user-apply-btn"
                onClick={handleApplyUserFilter}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
