import asyncio
import os
from contextlib import asynccontextmanager

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

load_dotenv()

from football_api import get_fixtures, get_cache_info, invalidate_cache
from espn_api import get_team_data, get_team_players, compute_h2h, strip_internal_fields
from stats import compute_team_stats, compute_h2h_stats
from llm_client import analyze


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title="Sports Feed API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/fixtures")
async def fixtures(day: int = 0, force: bool = False):
    if day not in (0, 1, 2):
        raise HTTPException(status_code=400, detail="day deve ser 0, 1 ou 2")
    try:
        data = await get_fixtures(day_offset=day, force=force)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))
    limit = os.environ.get("FOOTBALL_LIMIT_PER_DAY", "100")
    return JSONResponse(content=data, headers={"X-Football-Daily-Limit": limit})


@app.get("/fixtures/cache")
async def fixtures_cache_info():
    return get_cache_info()


@app.delete("/fixtures/cache")
async def fixtures_cache_clear(day: int | None = None):
    invalidate_cache(day)
    return {"invalidated": day if day is not None else "all"}


class AnalyzeRequest(BaseModel):
    fixture_id: int
    home_team_id: int | None = None
    home_team_name: str
    away_team_id: int | None = None
    away_team_name: str
    provider: str
    api_key: str


@app.post("/analyze")
async def analyze_fixture(req: AnalyzeRequest, debug: bool = False):
    try:
        (home_games, home_espn_id, home_league), (away_games, away_espn_id, away_league) = await asyncio.gather(
            get_team_data(req.home_team_name),
            get_team_data(req.away_team_name),
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Erro ao buscar dados ESPN: {e}")

    h2h_games = compute_h2h(home_games, away_espn_id)

    data = {
        "home_team": req.home_team_name,
        "away_team": req.away_team_name,
        "home_stats": compute_team_stats(home_games),
        "home_last10": strip_internal_fields(home_games),
        "away_stats": compute_team_stats(away_games),
        "away_last10": strip_internal_fields(away_games),
        "h2h": compute_h2h_stats(h2h_games, req.home_team_name, req.away_team_name),
    }

    if debug:
        return JSONResponse(content={"debug_data": data})

    # Busca estatísticas de jogadores via ESPN e análise LLM em paralelo
    home_players: list = []
    away_players: list = []

    async def _fetch_players() -> None:
        nonlocal home_players, away_players
        try:
            home_players, away_players = await asyncio.gather(
                get_team_players(home_espn_id, home_league),
                get_team_players(away_espn_id, away_league),
            )
        except Exception:
            pass  # estatísticas de jogadores são opcionais

    try:
        analysis, _ = await asyncio.gather(
            analyze(req.provider, req.api_key, data),
            _fetch_players(),
        )
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Erro na LLM: {e}")

    return JSONResponse(content={
        "analysis": analysis,
        "stats": data,
        "players": {"home": home_players, "away": away_players},
    })


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
