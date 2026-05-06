from datetime import datetime, timedelta
import requests
from dotenv import load_dotenv
from airflow.providers.postgres.hooks.postgres import PostgresHook

import os

load_dotenv()

FOOTBALL_API_KEY = os.getenv("FOOTBALL_API_KEY")
FOOTBALL_API_URL = os.getenv("FOOTBALL_API_URL")
FEATURED_LEAGUES = {2, 39, 71}


pg_hook = PostgresHook(postgres_conn_id='DB_TIRO_CERTO_ON_PREMISE')


def get_fixtures_5_days():
    today = datetime.today()
    dates = [(today + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(5)]

    url = f"https://{FOOTBALL_API_URL}/fixtures"
    headers = {"x-apisports-key": FOOTBALL_API_KEY}

    all_fixtures = []

    for date in dates:
        response = requests.get(url, headers=headers, params={"date": date})

        if response.status_code != 200:
            print(f"[{date}] HTTP error {response.status_code}")
            continue

        data = response.json()
        if data.get("errors"):
            print(f"[{date}] API error: {data['errors']}")
            continue

        fixtures = [
            f for f in data.get("response", [])
            if f["league"]["id"] in FEATURED_LEAGUES
        ]
        all_fixtures.extend(fixtures)
        print(f"[{date}] {len(fixtures)} jogos encontrados")

    print(f"\nTotal: {len(all_fixtures)} jogos em 5 dias")
    return all_fixtures

def treatment_fixtures_for_insertion(all_fixtures):
    treated = []
    for f in all_fixtures:
        treated.append({
            "fixture_id": f["fixture"]["id"],
            "date": f["fixture"]["date"],
            "league_id": f["league"]["id"],
            "home_team_id": f["teams"]["home"]["id"],
            "away_team_id": f["teams"]["away"]["id"],
            "status": f["fixture"]["status"]["short"],
        })
    return treated

def check_fixtures_in_db(treated_fixtures):
    existing_ids = pg_hook.get_pandas_df("SELECT fixture_id FROM fixtures")["fixture_id"].tolist()
    new_fixtures = [f for f in treated_fixtures if f["fixture_id"] not in existing_ids]
    print(f"{len(new_fixtures)} novos jogos encontrados")
    return new_fixtures

def insert_new_fixtures(new_fixtures):

    values = [
        (
            f["fixture_id"],
            f["date"],
            f["league_id"],
            f["home_team_id"],
            f["away_team_id"],
            f["status"]
        )
        for f in new_fixtures
    ]

    insert_query = """
    INSERT INTO fixtures (fixture_id, date, league_id, home_team_id, away_team_id, status)
    VALUES %s
    ON CONFLICT (fixture_id) DO NOTHING;
    """
    pg_hook.run(insert_query, parameters=(values,))
    print(f"{len(new_fixtures)} novos jogos inseridos no banco.")


all_fixtures = get_fixtures_5_days()
treated_fixtures = treatment_fixtures_for_insertion(all_fixtures)
new_fixtures = check_fixtures_in_db(treated_fixtures)
insert_new_fixtures(new_fixtures)