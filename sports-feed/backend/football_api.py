import httpx
import os
import time
from datetime import date, timedelta

# Brasileirão Série A = 71, Premier League = 39, UEFA Champions League = 2
FEATURED_LEAGUES = {2, 39, 71}

# Cache em memória: {day_offset: (data, timestamp)}
_fixtures_cache: dict[int, tuple[list, float]] = {}
# TTL em segundos por offset
_CACHE_TTL = {0: 20 * 60, 1: 60 * 60, 2: 2 * 60 * 60}

# Cache de estatísticas de jogadores: {team_id: (data, timestamp)}
_player_stats_cache: dict[int, tuple[list, float]] = {}
_PLAYER_STATS_TTL = 60 * 60  # 1 hora

_LIVE_STATUSES = {"1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"}
_FINISHED_STATUSES = {"FT", "AET", "PEN"}


def _base_url() -> str:
    host = os.environ["FOOTBALL_API_URL"].rstrip("/")
    if not host.startswith("http"):
        host = f"https://{host}"
    return host


def _headers() -> dict:
    return {"x-apisports-key": os.environ["FOOTBALL_API_KEY"]}


def _fixture_status(short: str) -> str:
    if short in _LIVE_STATUSES:
        return "live"
    if short in _FINISHED_STATUSES:
        return "finished"
    return "upcoming"


def _check_api_errors(payload: dict) -> None:
    errors = payload.get("errors", {})
    if errors:
        msg = next(iter(errors.values())) if isinstance(errors, dict) else str(errors)
        raise ValueError(f"API-Football: {msg}")


def _parse_target_date(offset: int) -> date:
    return date.today() + timedelta(days=offset)


def get_cache_info() -> dict:
    now = time.monotonic()
    info = {}
    for offset, (data, ts) in _fixtures_cache.items():
        ttl = _CACHE_TTL[offset]
        age = int(now - ts)
        info[offset] = {
            "fixtures": len(data),
            "age_seconds": age,
            "ttl_seconds": ttl,
            "expires_in": max(0, ttl - age),
        }
    return info


def invalidate_cache(day_offset: int | None = None) -> None:
    if day_offset is None:
        _fixtures_cache.clear()
    else:
        _fixtures_cache.pop(day_offset, None)


async def get_fixtures(day_offset: int = 0, force: bool = False) -> list[dict]:
    now = time.monotonic()

    if not force and day_offset in _fixtures_cache:
        cached_data, cached_at = _fixtures_cache[day_offset]
        if now - cached_at < _CACHE_TTL[day_offset]:
            return cached_data

    target = _parse_target_date(day_offset)
    async with httpx.AsyncClient() as client:
        r = await client.get(
            f"{_base_url()}/fixtures",
            params={"date": target.isoformat()},
            headers=_headers(),
            timeout=15,
        )
        r.raise_for_status()

    payload = r.json()
    _check_api_errors(payload)

    result = []
    for f in payload.get("response", []):
        league_id = f["league"]["id"]
        if league_id not in FEATURED_LEAGUES:
            continue
        status = _fixture_status(f["fixture"]["status"]["short"])
        if status == "finished":
            continue
        result.append({
            "fixture_id": f["fixture"]["id"],
            "date": f["fixture"]["date"],
            "status": status,
            "status_elapsed": f["fixture"]["status"].get("elapsed"),
            "home_team": {
                "id": f["teams"]["home"]["id"],
                "name": f["teams"]["home"]["name"],
                "logo": f["teams"]["home"]["logo"],
            },
            "away_team": {
                "id": f["teams"]["away"]["id"],
                "name": f["teams"]["away"]["name"],
                "logo": f["teams"]["away"]["logo"],
            },
            "league": {
                "name": f["league"]["name"],
                "country": f["league"]["country"],
                "logo": f["league"]["logo"],
            },
            "score": {
                "home": f["goals"]["home"],
                "away": f["goals"]["away"],
            },
        })

    result.sort(key=lambda x: x["date"])
    _fixtures_cache[day_offset] = (result, now)
    return result


def _parse_fixture(f: dict, team_id: int) -> dict:
    home_id = f["teams"]["home"]["id"]
    is_home = home_id == team_id
    opponent = f["teams"]["away"]["name"] if is_home else f["teams"]["home"]["name"]

    home_goals = f["goals"]["home"]
    away_goals = f["goals"]["away"]

    if home_goals is None or away_goals is None:
        result = "?"
        scored = None
        conceded = None
    else:
        scored = home_goals if is_home else away_goals
        conceded = away_goals if is_home else home_goals
        if scored > conceded:
            result = "W"
        elif scored < conceded:
            result = "L"
        else:
            result = "D"

    return {
        "date": f["fixture"]["date"],
        "opponent": opponent,
        "result": result,
        "scored": scored,
        "conceded": conceded,
        "venue": "home" if is_home else "away",
    }


def _last_n_finished(fixtures: list, team_id: int, n: int = 10) -> list[dict]:
    finished = [
        f for f in fixtures
        if f["fixture"]["status"]["short"] in _FINISHED_STATUSES
    ]
    finished.sort(key=lambda f: f["fixture"]["date"], reverse=True)
    return [_parse_fixture(f, team_id) for f in finished[:n]]


async def get_team_last10(team_id: int) -> list[dict]:
    season = date.today().year
    async with httpx.AsyncClient() as client:
        r = await client.get(
            f"{_base_url()}/fixtures",
            params={"team": team_id, "season": season},
            headers=_headers(),
            timeout=15,
        )
        r.raise_for_status()

    payload = r.json()
    _check_api_errors(payload)
    return _last_n_finished(payload.get("response", []), team_id)


async def get_team_player_stats(team_id: int) -> list[dict]:
    """Busca estatísticas individuais de jogadores da temporada atual via API-Football."""
    now = time.monotonic()
    if team_id in _player_stats_cache:
        cached_data, cached_at = _player_stats_cache[team_id]
        if now - cached_at < _PLAYER_STATS_TTL:
            return cached_data

    season = date.today().year
    async with httpx.AsyncClient() as client:
        r = await client.get(
            f"{_base_url()}/players",
            params={"team": team_id, "season": season},
            headers=_headers(),
            timeout=25,
        )
        r.raise_for_status()

    payload = r.json()
    _check_api_errors(payload)

    players: list[dict] = []
    for entry in payload.get("response", []):
        info = entry.get("player", {})
        stats_list = entry.get("statistics", [])
        if not stats_list:
            continue
        s = stats_list[0]

        games   = s.get("games", {})
        goals_s = s.get("goals", {})
        shots_s = s.get("shots", {})
        cards_s = s.get("cards", {})

        # "appearences" é typo intencional da API
        appearances = games.get("appearences") or 0
        if appearances == 0:
            continue

        players.append({
            "name":             info.get("name") or "?",
            "photo":            info.get("photo") or "",
            "position":         games.get("position") or "",
            "appearances":      appearances,
            "goals":            goals_s.get("total") or 0,
            "assists":          goals_s.get("assists") or 0,
            "shots_total":      shots_s.get("total") or 0,
            "shots_on_target":  shots_s.get("on") or 0,
            "yellow_cards":     cards_s.get("yellow") or 0,
            "red_cards":        cards_s.get("red") or 0,
        })

    _player_stats_cache[team_id] = (players, now)
    return players


async def get_h2h(home_id: int, away_id: int) -> list[dict]:
    async with httpx.AsyncClient() as client:
        r = await client.get(
            f"{_base_url()}/fixtures/headtohead",
            params={"h2h": f"{home_id}-{away_id}"},
            headers=_headers(),
            timeout=15,
        )
        r.raise_for_status()

    payload = r.json()
    _check_api_errors(payload)
    return _last_n_finished(payload.get("response", []), home_id)
