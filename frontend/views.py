
import json
import os
import logging
import re
import csv
from decimal import Decimal, InvalidOperation

from django.shortcuts import render
from django.http import JsonResponse, HttpResponse, HttpResponseBadRequest
from django.views.decorators.http import require_POST
from django.views.decorators.csrf import ensure_csrf_cookie

from django.shortcuts import render, get_object_or_404
from django.http import JsonResponse
from .models import Conversation, ChatMessage


from dotenv import load_dotenv
from groq import Groq

from .census import get_district_data
from .district_lookup import lookup_districts
from .housing import get_housing_data


load_dotenv()

logger = logging.getLogger(__name__)

# Official sources ʻIke may recommend when it can't find an answer
REFERRAL_SITES = """
- Hawaiʻi State Legislature (bills, legislators, hearings): https://www.capitol.hawaii.gov
- Hawaiʻi Office of Elections (voting, polling places, district maps): https://elections.hawaii.gov
- U.S. Census Bureau data (population and demographic statistics): https://data.census.gov
- Hawaiʻi Statewide GIS Program (maps and boundary data): https://planning.hawaii.gov/gis/
- DBEDT Research & Economic Analysis (state economic data): https://dbedt.hawaii.gov/economic/
- City and County of Honolulu (Oʻahu county services): https://www.honolulu.gov
- State of Hawaiʻi portal (general state services): https://portal.ehawaii.gov
"""

# Homepage
@ensure_csrf_cookie
def home(request):
    if not request.session.session_key:
        request.session.create()
    return render(request, "frontend/index.html")

def _session_conversation(request, conversation_id):
    return get_object_or_404(
        Conversation,
        pk=conversation_id,
        session_key=request.session.session_key
    )


def chat_history(request):
    conversations = Conversation.objects.filter(
        session_key=request.session.session_key
    )

    return JsonResponse({
        "conversations": [
            {
                "id": item.id,
                "title": item.title,
                "updated_at": item.updated_at.isoformat()
            }
            for item in conversations
        ]
    })


def conversation_detail(request, conversation_id):
    conversation = _session_conversation(
        request, conversation_id
    )

    return JsonResponse({
        "id": conversation.id,
        "title": conversation.title,
        "messages": [
            {
                "role": item.role,
                "content": item.content
            }
            for item in conversation.messages.all()
        ]
    })

# Detect House or Senate district in a user's question
def detect_district(message):
    """Find a House or Senate district mentioned in a question."""

    match = re.search(
        r"\b(house|senate)\s+(?:district\s+)?(\d{1,2})\b",
        message,
        re.IGNORECASE
    )

    if not match:
        return None

    chamber = match.group(1).lower()
    district = int(match.group(2))

    maximum = 51 if chamber == "house" else 25

    if not 1 <= district <= maximum:
        return None

    return chamber, district


# Detect latitude and longitude in a user's question
def detect_coordinates(message):
    """Find coordinates written as latitude X, longitude Y."""

    match = re.search(
        r"\blatitude\s*[:=]?\s*(-?\d+(?:\.\d+)?)"
        r"\s*,?\s*longitude\s*[:=]?\s*(-?\d+(?:\.\d+)?)\b",
        message,
        re.IGNORECASE
    )

    if not match:
        return None

    latitude = float(match.group(1))
    longitude = float(match.group(2))

    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return None

    return latitude, longitude


# Groq chatbot — ʻIke
@require_POST
def chat(request):
    try:
        data = json.loads(request.body)

        message = data.get("message", "")
        conversation_id = data.get("conversation_id")


        if not isinstance(message, str) or not message.strip():
            return JsonResponse(
                {"error": "Please enter a message."},
                status=400
            )

        message = message.strip()

          
        # Identify districts from coordinates when provided
        coordinates = detect_coordinates(message)
        location_districts = None

        if coordinates:
            latitude, longitude = coordinates

            try:
                location_districts = lookup_districts(
                    latitude,
                    longitude
                )
            except Exception:
                logger.exception("GIS district lookup failed")

        # Identify the district mentioned in the question
        district_info = detect_district(message)
        census_data = None
        census_error = False

        # Retrieve official Census data
        if district_info:
            chamber, district_number = district_info

            try:
                census_data = get_district_data(
                    chamber,
                    district_number
                )
            except Exception:
                logger.exception("Census API request failed")
                census_error = True
                # Retrieve verified affordable housing data
        housing_context = ""

        if district_info:
            chamber, district_number = district_info

            try:
                housing_data = get_housing_data(
                    chamber,
                    district_number
                )

                housing_context = (
                    "\n\nVerified affordable rental housing data:\n"
                    f"{json.dumps(housing_data, indent=2)}\n"
                    "Use this information for housing questions. "
                    "Identify the source and February 2023 date. "
                    "Reported units are not current vacancies "
                    "or necessarily exclusively affordable units. "
                    "Project counts represent inventory records. "
                    "Do not invent housing information."
                )

            except Exception:
                logger.exception("Housing data lookup failed")

                housing_context = (
                    "\n\nVerified housing data is unavailable. "
                    "Do not guess housing statistics."
                )

        # Check Groq API key
        api_key = os.getenv("GROQ_API_KEY")

        if not api_key:
            logger.error("GROQ_API_KEY is not configured")
            return JsonResponse(
                {"error": "AI service is not configured."},
                status=503
            )
        
         # Create or retrieve the conversation
        if not request.session.session_key:
            request.session.create()

        if conversation_id:
            conversation = Conversation.objects.filter(
                id=conversation_id,
                session_key=request.session.session_key
            ).first()

            if not conversation:
                return JsonResponse(
                    {"error": "Conversation not found."},
                    status=404
                )
        else:
            conversation = Conversation.objects.create(
                session_key=request.session.session_key,
                title="New conversation"
            )

        # Load earlier messages BEFORE saving the new user message
        history = [
            {
                "role": item.role,
                "content": item.content
            }
            for item in conversation.messages.all()
        ]

        # Set the title using the first message
        if not history:
            conversation.title = message[:60]
            conversation.save(update_fields=["title"])

        # Save the user's new message
        ChatMessage.objects.create(
            conversation=conversation,
            role="user",
            content=message
        )

        # Prepare verified Census information for Groq
        census_context = ""

        if census_data:
            census_context = (
                "\n\nVerified Census data for the requested district:\n"
                f"{json.dumps(census_data, indent=2)}\n"
                "Source: U.S. Census Bureau, "
                "2024 American Community Survey 5-Year Estimates.\n"
                "Geography: 2024 state legislative district.\n"
                "B01003_001E = total population estimate.\n"
                "B01003_001M = population margin of error.\n"
                "B19013_001E = median household income "
                "estimate in dollars.\n"
                "B19013_001M = income margin of error "
                "in dollars.\n"
                "Margins of error use the 90% confidence level.\n"
                "Use these values when answering relevant questions. "
                "Include the source, year, and margin of error. "
                "Do not invent additional statistics."
            )

        elif census_error:
            census_context = (
                "\n\nThe Census API could not be reached. "
                "Explain that current verified district statistics "
                "are temporarily unavailable. "
                "Do not guess numerical values."
            )

        # Prepare verified GIS district information for Groq
        location_context = ""

        if location_districts:
            location_context = (
                "\n\nVerified geographic district lookup:\n"
                f"Latitude: {latitude}\n"
                f"Longitude: {longitude}\n"
                f"State House District: "
                f"{location_districts['house_district']}\n"
                f"State Senate District: "
                f"{location_districts['senate_district']}\n"
                "Source: State of Hawaiʻi GIS Program, "
                "2022 legislative district boundaries.\n"
                "Use these district numbers when answering "
                "the user's location-based question. "
                "If a district is None, explain that it "
                "could not be uniquely identified. "
                "Do not guess missing district numbers."
            )

        elif coordinates:
            location_context = (
                "\n\nA geographic district lookup was attempted "
                "but verified results are unavailable. "
                "Do not guess district numbers."
            )

        # Connect to Groq
        client = Groq(api_key=api_key)

        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are ʻIke, the AI assistant for "
                        "Know Your District, a civic information "
                        "website focused on Hawaiʻi. "
                        "Your name is ʻIke, not Know Your District. "
                        "Introduce yourself as ʻIke when greeting "
                        "users or when asked who you are. "
                        "Be welcoming, helpful, and respectful "
                        "of Hawaiʻi and its communities. "
                        "Help residents understand Hawaiʻi's "
                        "legislative districts. "
                        "Explain information clearly and accurately. "
                        "Use verified Census data provided in the "
                        "conversation when answering statistical "
                        "questions. "
                        "Use verified GIS results when identifying "
                        "districts from coordinates. "
                        "Always identify the source, year, and "
                        "geography of reported statistics. "
                        "Include margins of error when available. "
                        "Do not invent demographic statistics, "
                        "district boundaries, or official sources. "
                        "If verified data is unavailable, explain "
                        "that you cannot confirm specific values. "
                        "When you cannot answer a question with "
                        "verified data, say so briefly, then "
                        "recommend the one or two most relevant "
                        "websites from this approved list, with a "
                        "short note on what the person can find "
                        "there. Only recommend sites from this "
                        "list and never invent URLs:\n"
                        + REFERRAL_SITES +
                        "\n"
                        "Do not claim to have independently "
                        "searched government websites."
                    )
                },
                 # Include previous messages in this conversation
                *history,

                # Include the current user message
                {
                    "role": "user",
                    "content": (
                        message
                        + census_context
                        + location_context
                        + housing_context
                    )
                }
            ],
            temperature=0.3,
            max_completion_tokens=1024
        )

        reply = response.choices[0].message.content
        if not reply:
            reply = "No response generated."

        # Save ʻIke's response
        ChatMessage.objects.create(
            conversation=conversation,
            role="assistant",
            content=reply
        )

        # Update conversation activity
        conversation.save(update_fields=["updated_at"])

        download_url = None

        if district_info and census_data:
            download_url = (
                f"/download/{district_info[0]}/{district_info[1]}/"
            )

        return JsonResponse({
            "reply": reply,
            "conversation_id": conversation.id,
            "title": conversation.title,
            "download_url": download_url
        })
       

    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse(
            {"error": "Invalid message format."},
            status=400
        )

    except Exception:
        logger.exception("Chatbot request failed")

        return JsonResponse(
            {
                "error": (
                    "Unable to process your request. "
                    "Please try again."
                )
            },
            status=502
        )


INDICATORS = [
    ("Total population", "B01003_001E", "B01003_001M", "B01003"),
    ("Median household income (USD)", "B19013_001E", "B19013_001M", "B19013"),
    ("Median age (years)", "B01002_001E", "B01002_001M", "B01002"),
    ("Per capita income (USD)", "B19301_001E", "B19301_001M", "B19301"),
    ("Median gross rent (USD per month)", "B25064_001E", "B25064_001M", "B25064"),
    ("Median home value (USD)", "B25077_001E", "B25077_001M", "B25077"),
    ("People below poverty level", "B17001_002E", "B17001_002M", "B17001"),
    ("Owner-occupied housing units", "B25003_002E", "B25003_002M", "B25003"),
    ("Renter-occupied housing units", "B25003_003E", "B25003_003M", "B25003"),
]


def _clean_value(value):
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return "Not available"

    if not number.is_finite() or number < 0:
        return "Not available"

    return format(number, "f")


def download_source(request, chamber, district):
    chamber = chamber.lower()

    try:
        row = get_district_data(chamber, district)
    except ValueError:
        return HttpResponseBadRequest(
            "Unsupported chamber or district."
        )
    except Exception:
        logger.exception("Census download failed")
        return HttpResponse(
            "Census data is unavailable right now.",
            status=503
        )

    response = HttpResponse(content_type="text/csv")

    response["Content-Disposition"] = (
        f'attachment; filename="{chamber}_district_{district}_source.csv"'
    )

    writer = csv.writer(response)

    writer.writerow([
        "Geography",
        "Indicator",
        "Estimate",
        "Margin of error (90%)",
        "Census table",
        "Dataset",
        "Source",
    ])

    for label, estimate, moe, table in INDICATORS:
        writer.writerow([
            row.get("NAME", ""),
            label,
            _clean_value(row.get(estimate)),
            _clean_value(row.get(moe)),
            table,
            "2020-2024 ACS 5-year estimates",
            "U.S. Census Bureau API",
        ])

    return response
