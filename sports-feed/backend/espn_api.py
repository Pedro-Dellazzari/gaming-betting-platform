import httpx

_HEADERS = {"User-Agent": "Mozilla/5.0"}
_SEARCH_URL = "https://site.web.api.espn.com/apis/common/v3/search"
_SCHEDULE_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/teams/{team_id}/schedule"
_ROSTER_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/teams/{team_id}/roster"

_player_cache: dict[str, tuple[list, float]] = {}
_PLAYER_CACHE_TTL = 3600  # 1 hora


async def _search_team(name: str) -> tuple[str, str]:
    """Returns (espn_team_id, league_slug). Raises if not found."""
    async with httpx.AsyncClient(headers=_HEADERS) as client:
        r = await client.get(
            _SEARCH_URL,
            params={"query": name, "sport": "soccer", "type": "team"},
            timeout=10,
        )
        r.raise_for_status()

    items = [
        i for i in r.json().get("items", [])
        if i.get("type") == "team" and i.get("sport") == "soccer"
    ]
    if not items:
        raise ValueError(f"Time não encontrado na ESPN: {name}")

    best = items[0]
    league_slug = best.get("defaultLeagueSlug") or best.get("league")
    if not league_slug:
        raise ValueError(f"League slug não encontrado para: {name}")

    return str(best["id"]), league_slug


def _parse_event(event: dict, team_id: str) -> dict | None:
    """Parses one event into our format. Returns None for non-finished games."""
    comp = event.get("competitions", [{}])[0]
    if not comp.get("status", {}).get("type", {}).get("completed"):
        return None

    competitors = comp.get("competitors", [])
    if len(competitors) != 2:
        return None

    our = next((c for c in competitors if str(c["team"]["id"]) == team_id), None)
    opp = next((c for c in competitors if str(c["team"]["id"]) != team_id), None)
    if not our or not opp:
        return None

    def _score(c: dict) -> int:
        s = c.get("score", {})
        if isinstance(s, dict):
            return int(float(s.get("displayValue") or s.get("value") or 0))
        return int(s or 0)

    our_score = _score(our)
    opp_score = _score(opp)

    if our.get("winner") is True:
        result = "W"
    elif opp.get("winner") is True:
        result = "L"
    else:
        result = "D"

    return {
        "date": event.get("date", ""),
        "opponent": opp["team"]["displayName"],
        "opponent_id": str(opp["team"]["id"]),
        "result": result,
        "scored": our_score,
        "conceded": opp_score,
        "venue": "home" if our.get("homeAway") == "home" else "away",
    }


async def _fetch_schedule(league_slug: str, team_id: str) -> list[dict]:
    async with httpx.AsyncClient(headers=_HEADERS) as client:
        r = await client.get(
            _SCHEDULE_URL.format(league=league_slug, team_id=team_id),
            timeout=15,
        )
        r.raise_for_status()
    return r.json().get("events", [])


async def get_team_data(team_name: str) -> tuple[list[dict], str, str]:
    """
    Returns (last_10_finished_games, espn_team_id, league_slug).
    Each game dict has: date, opponent, opponent_id, result, scored, conceded, venue.
    """
    team_id, league_slug = await _search_team(team_name)
    events = await _fetch_schedule(league_slug, team_id)

    parsed = [p for e in events if (p := _parse_event(e, team_id)) is not None]
    parsed.sort(key=lambda x: x["date"], reverse=True)
    last10 = parsed[:10]

    return last10, team_id, league_slug


def compute_h2h(home_games: list[dict], away_team_id: str) -> list[dict]:
    """
    Cross-references the home team's schedule to find H2H encounters
    against the away team, using ESPN team ID for exact matching.
    """
    return [g for g in home_games if g.get("opponent_id") == away_team_id]


def strip_internal_fields(games: list[dict]) -> list[dict]:
    return [{k: v for k, v in g.items() if k != "opponent_id"} for g in games]


def _parse_athlete(athlete: dict) -> dict:
    headshot = athlete.get("headshot") or {}
    photo = headshot.get("href", "") if isinstance(headshot, dict) else ""

    pos = athlete.get("position") or {}
    position = pos.get("displayName", "") if isinstance(pos, dict) else ""

    # Stats may be embedded when ?enable=stats is used
    stats_vals: dict[str, float] = {}
    statistics = athlete.get("statistics") or {}
    for category in (statistics.get("splits") or {}).get("categories", []):
        for s in category.get("stats", []):
            name = s.get("name") or s.get("abbreviation") or ""
            if name:
                stats_vals[name] = float(s.get("value") or 0)

    def _int(key: str, *aliases: str) -> int:
        for k in (key, *aliases):
            if k in stats_vals:
                return int(stats_vals[k])
        return 0

    return {
        "name":            athlete.get("displayName") or athlete.get("fullName") or "?",
        "photo":           photo,
        "position":        position,
        "appearances":     _int("gamesPlayed", "GP"),
        "goals":           _int("goals", "G"),
        "assists":         _int("assists", "A"),
        "shots_total":     _int("shots", "SH"),
        "shots_on_target": _int("shotsOnTarget", "SOG"),
        "yellow_cards":    _int("yellowCards", "YC"),
        "red_cards":       _int("redCards", "RC"),
    }


async def get_team_players(team_id: str, league_slug: str) -> list[dict]:
    """Fetches team roster + available season stats from ESPN."""
    import time as _time
    cache_key = f"{league_slug}:{team_id}"
    now = _time.monotonic()
    if cache_key in _player_cache:
        cached, ts = _player_cache[cache_key]
        if now - ts < _PLAYER_CACHE_TTL:
            return cached

    async with httpx.AsyncClient(headers=_HEADERS) as client:
        r = await client.get(
            _ROSTER_URL.format(league=league_slug, team_id=team_id),
            params={"enable": "stats"},
            timeout=15,
        )
        r.raise_for_status()

    data = r.json()

    # ESPN may return athletes as a flat list or grouped by position group
    raw = data.get("athletes", [])
    all_athletes: list[dict] = []
    for item in raw:
        if "items" in item:
            all_athletes.extend(item["items"])
        elif "id" in item:
            all_athletes.append(item)

    players = [_parse_athlete(a) for a in all_athletes]
    _player_cache[cache_key] = (players, now)
    return players
