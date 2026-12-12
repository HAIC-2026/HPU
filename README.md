# Know Your District

Know Your District is a Django web application that helps users explore
Hawaiʻi House and Senate districts through an AI chatbot, Census data, and an interactive ArcGIS map.

## Features

- Chat with AI chatbot ʻIke
- Look up districts statistic data
- View Census demographic data
- Download district data as CSV
- Browse an interactive House and Senate district map
- Change text size and enable colorblind mode
- Save chat history locally in the browser

## Setup

- python3 -m venv venv
- source venv/bin/activate
- pip install -r requirements.txt
- python manage.py migrate
- python manage.py runserver

Create a `.env` file:

GROQ_API_KEY="your-groq-api-key"
CENSUS_API_KEY="your-census-api-key"
DEBUG=True

Localhost: `http://127.0.0.1:8000/`.

## Data Sources

- U.S. Census Bureau, 2024 ACS 5-year estimates
- State of Hawaiʻi 2022 legislative district boundaries
- Groq
- ArcGIS Maps SDK
