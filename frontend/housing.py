from pathlib import Path
from functools import lru_cache

import geopandas as gpd
import pandas as pd


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"

HOUSING_PATH = (
    DATA_DIR
    / "Afford_Rent_Hsng_Inv_HHFDC"
    / "Afford_Rent_Hsng_Inv_HHFDC.shp"
)


HOUSING_TYPES = {
    "F": "Family Housing",
    "E": "Elderly Housing",
    "F(FPH)": "Family Federal Public Housing",
    "F(SPH)": "Family State Public Housing",
    "E(FPH)": "Elderly Federal Public Housing",
    "E(SPH)": "Elderly State Public Housing",
    "SN": "Special Needs Housing",
    "LH(AG)": "Agricultural Labor Housing",
}


@lru_cache(maxsize=2)
def load_housing_data(chamber):
    """Match housing records to legislative districts."""

    if chamber not in ("house", "senate"):
        raise ValueError("Invalid chamber.")

    housing = gpd.read_file(HOUSING_PATH)

    districts = gpd.read_file(
        DATA_DIR / f"{chamber}22.shp.zip"
    ).to_crs(housing.crs)

    field = (
        "St_House" if chamber == "house"
        else "St_Senate"
    )

    matched = gpd.sjoin(
        housing,
        districts[[field, "geometry"]],
        how="left",
        predicate="intersects"
    )

    counts = matched.groupby(level=0)[field].count()

    if len(counts) != len(housing) or not (counts == 1).all():
        raise ValueError(
            "Housing district matching failed."
        )

    return matched


def get_housing_data(chamber, district):
    """Retrieve housing inventory information by district."""

    if chamber not in ("house", "senate"):
        raise ValueError("Invalid chamber.")

    district = int(district)

    maximum = 51 if chamber == "house" else 25

    if not 1 <= district <= maximum:
        raise ValueError("Invalid district number.")

    field = (
        "St_House" if chamber == "house"
        else "St_Senate"
    )

    prefix = "H" if chamber == "house" else "S"

    district_id = f"{prefix}{district:02d}"

    housing = load_housing_data(chamber)

    selected = housing[
        housing[field] == district_id
    ]

    projects = []

    for _, row in selected.iterrows():

        housing_type = str(row["Type"])

        projects.append({
            "name": str(row["Project"]),
            "type": HOUSING_TYPES.get(
                housing_type,
                housing_type
            ),
            "address": str(row["Address"]),
            "city": str(row["City"]),
            "island": str(row["Island"]),
            "units": int(row["Units"]),
            "managing_agency": (
                str(row["Managing_A"])
                if pd.notna(row["Managing_A"])
                else None
            ),
            "telephone": (
                str(row["Telephone"])
                if pd.notna(row["Telephone"])
                else None
            ),
            "website_or_email": (
                str(row["Web_Email"])
                if pd.notna(row["Web_Email"])
                else None
            ),
        })

    return {
        "district": district_id,
        "project_count": len(projects),
        "total_reported_units": sum(
            project["units"] for project in projects
        ),
        "projects": projects,
        "source": (
            "Hawaii Housing Finance and "
            "Development Corporation (HHFDC)"
        ),
        "dataset": "Affordable Rental Housing Inventory",
        "data_date": "February 2023",
        "boundary_year": 2022,
        "limitations": (
            "Historical inventory. Projects without "
            "addresses were excluded. Reported units "
            "do not represent current vacancies or "
            "necessarily exclusively affordable units. "
            "Project counts represent inventory records."
        ),
    }