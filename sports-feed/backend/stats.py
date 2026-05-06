from datetime import datetime, timezone


def _record(games: list[dict]) -> dict:
    if not games:
        return {"games": 0, "wins": 0, "draws": 0, "losses": 0,
                "goals_scored_avg": 0.0, "goals_conceded_avg": 0.0}
    n = len(games)
    return {
        "games": n,
        "wins":   sum(1 for g in games if g["result"] == "W"),
        "draws":  sum(1 for g in games if g["result"] == "D"),
        "losses": sum(1 for g in games if g["result"] == "L"),
        "goals_scored_avg":   round(sum(g["scored"]   for g in games) / n, 2),
        "goals_conceded_avg": round(sum(g["conceded"] for g in games) / n, 2),
    }


def compute_team_stats(games: list[dict]) -> dict:
    """Compute aggregate stats from last N finished games (sorted newest first)."""
    n = len(games)
    if n == 0:
        return {"games_analyzed": 0}

    home_games = [g for g in games if g["venue"] == "home"]
    away_games = [g for g in games if g["venue"] == "away"]

    # Days since last match
    days_since: int | None = None
    try:
        last_dt = datetime.fromisoformat(games[0]["date"].replace("Z", "+00:00"))
        days_since = (datetime.now(timezone.utc) - last_dt).days
    except Exception:
        pass

    return {
        "games_analyzed": n,
        "wins":   sum(1 for g in games if g["result"] == "W"),
        "draws":  sum(1 for g in games if g["result"] == "D"),
        "losses": sum(1 for g in games if g["result"] == "L"),
        "goals_scored_avg":   round(sum(g["scored"]   for g in games) / n, 2),
        "goals_conceded_avg": round(sum(g["conceded"] for g in games) / n, 2),
        "clean_sheets":    sum(1 for g in games if g["conceded"] == 0),
        "failed_to_score": sum(1 for g in games if g["scored"] == 0),
        "btts_count":      sum(1 for g in games if g["scored"] > 0 and g["conceded"] > 0),
        "over_2_5_count":  sum(1 for g in games if g["scored"] + g["conceded"] >= 3),
        "last_5_form":     " ".join(g["result"] for g in games[:5]),
        "days_since_last_match": days_since,
        "home_record": _record(home_games),
        "away_record": _record(away_games),
    }


def compute_h2h_stats(h2h_games: list[dict], home_team: str, away_team: str) -> dict:
    """Compute H2H summary. h2h_games are from home team's perspective, newest first."""
    total = len(h2h_games)
    if total == 0:
        return {
            "total_matches": 0,
            "home_team_wins": 0, "away_team_wins": 0, "draws": 0,
            "avg_goals_per_match": 0.0,
            "btts_count": 0,
            "last_3_results": [],
            "note": "Sem confrontos diretos encontrados no período analisado.",
        }

    last_3 = []
    for g in h2h_games[:3]:
        hs, as_ = g["scored"], g["conceded"]
        last_3.append({
            "date": g["date"][:10],
            "score": f"{home_team} {hs}–{as_} {away_team}",
            "result": "home_win" if g["result"] == "W" else ("away_win" if g["result"] == "L" else "draw"),
        })

    total_goals = sum(g["scored"] + g["conceded"] for g in h2h_games)

    return {
        "total_matches": total,
        "home_team_wins": sum(1 for g in h2h_games if g["result"] == "W"),
        "away_team_wins": sum(1 for g in h2h_games if g["result"] == "L"),
        "draws":          sum(1 for g in h2h_games if g["result"] == "D"),
        "avg_goals_per_match": round(total_goals / total, 2),
        "btts_count": sum(1 for g in h2h_games if g["scored"] > 0 and g["conceded"] > 0),
        "last_3_results": last_3,
    }
