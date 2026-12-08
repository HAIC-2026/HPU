const mapButton = document.getElementById("interactive-map-button");
const backButton = document.getElementById("back-to-chat-button");
const newChatButton = document.getElementById("new-chat-button");

const chatArea = document.getElementById("chat-messages");
const promptArea = document.getElementById("prompt-area");
const mapSection = document.getElementById("map-section");
const mapContainer = document.getElementById("district-map");
const districtSelector = document.getElementById("district-layer");
const history = document.getElementById("history");
const footer = mapSection.querySelector(".map-footer");

const housingToggle = document.getElementById("housing-layer-toggle");
const housingLegend = document.getElementById("housing-legend");

let initialized = false;
let initializing = false;

let arcgisMap = null;
let houseLayer = null;
let senateLayer = null;
let housingLayer = null;


// =========================================
// DISTRICT LAYER CONFIGURATION
// =========================================

function createDistrictLayer(GeoJSONLayer, type) {

    const isHouse = type === "house";

    const districtType = isHouse ? "House" : "Senate";

    const numberField = isHouse
        ? "St_House"
        : "St_Senate";

    const nameField = isHouse
        ? "House_Name"
        : "Sen_Name";

    const url = isHouse
        ? mapContainer.dataset.houseUrl
        : mapContainer.dataset.senateUrl;

    return new GeoJSONLayer({

        url: new URL(url, window.location.href).href,

        title: `${districtType} Districts`,

        visible: isHouse,

        outFields: ["*"],

        renderer: {
            type: "simple",

            symbol: {
                type: "simple-fill",

                color: isHouse
                    ? [8, 126, 131, 0.25]
                    : [0, 90, 156, 0.25],

                outline: {
                    color: isHouse
                        ? "#087e83"
                        : "#005a9c",

                    width: 1.8
                }
            }
        },

        labelingInfo: [{
            labelExpressionInfo: {
                expression: `$feature.${numberField}`
            },

            symbol: {
                type: "text",
                color: "#233b3b",
                haloColor: "#ffffff",
                haloSize: 2,

                font: {
                    size: 11,
                    weight: "bold"
                }
            },

            labelPlacement: "always-horizontal"
        }],

        labelsVisible: true,

        popupTemplate: {

            title: `${districtType} District {${numberField}}`,

            expressionInfos: [
                {
                    name: "population",
                    title: "Total Population",
                    expression: `
                        return Text(
                            $feature.Population,
                            "#,###"
                        );
                    `
                },
                {
                    name: "population_moe",
                    title: "Population Margin of Error",
                    expression: `
                        if (IsEmpty($feature.Population_MOE)) {
                            return $feature.Population_MOE_Status;
                        }

                        return "± " + Text(
                            $feature.Population_MOE,
                            "#,##0"
                        );
                    `
                },
                {
                    name: "median_income",
                    title: "Median Household Income",
                    expression: `
                        return "$" + Text(
                            $feature.Median_Income,
                            "#,###"
                        );
                    `
                },
                {
                    name: "income_moe",
                    title: "Income Margin of Error",
                    expression: `
                        if (IsEmpty($feature.Income_MOE)) {
                            return $feature.Income_MOE_Status;
                        }

                        return "± $" + Text(
                            $feature.Income_MOE,
                            "#,##0"
                        );
                    `
                },
                {
                    name: "housing_records",
                    title: "Housing Inventory Records",
                    expression: `
                        return Text(
                            $feature.Housing_Records,
                            "#,##0"
                        );
                    `
                },
                {
                    name: "housing_units",
                    title: "Total Reported Housing Units",
                    expression: `
                        return Text(
                            $feature.Housing_Units,
                            "#,##0"
                        );
                    `
                }
            ],

            content: [
                {
                    type: "fields",

                    fieldInfos: [
                        {
                            fieldName: numberField,
                            label: "District Number"
                        },
                        {
                            fieldName: nameField,
                            label: "District Name"
                        },
                        {
                            fieldName: "County",
                            label: "Island"
                        },
                        {
                            fieldName: "expression/population",
                            label: "Total Population"
                        },
                        {
                            fieldName: "expression/population_moe",
                            label: "Population Margin of Error"
                        },
                        {
                            fieldName: "expression/median_income",
                            label: "Median Household Income"
                        },
                        {
                            fieldName: "expression/income_moe",
                            label: "Income Margin of Error"
                        },
                        {
                            fieldName: "Census_Source",
                            label: "Census Data Source"
                        }
                    ]
                },
                {
                    type: "text",
                    text: "Source: U.S. Census Bureau, American Community Survey. Margins of error use a 90% confidence level. Census estimates use 2024 district geography; displayed boundaries use Hawaiʻi's 2022 district dataset."
                },
                {
                    type: "text",
                    text: "<h3>Affordable Rental Housing</h3>"
                },
                {
                    type: "fields",

                    fieldInfos: [
                        {
                            fieldName: "expression/housing_records",
                            label: "Housing Inventory Records"
                        },
                        {
                            fieldName: "expression/housing_units",
                            label: "Total Reported Housing Units"
                        },
                        {
                            fieldName: "Housing_Source",
                            label: "Housing Data Source"
                        },
                        {
                            fieldName: "Housing_Date",
                            label: "Housing Data Date"
                        }
                    ]
                },
                {
                    type: "text",
                    text: "Source: HHFDC Affordable Rental Housing Inventory, February 2023. Projects without addresses were excluded. Reported units do not represent current vacancies or necessarily exclusively affordable units."
                }
            ]
        }
    });
}


// =========================================
// AFFORDABLE HOUSING LAYER
// =========================================

function createHousingLayer(GeoJSONLayer) {

    return new GeoJSONLayer({

        url: new URL(
            mapContainer.dataset.housingUrl,
            window.location.href
        ).href,

        title: "Affordable Rental Housing",

        visible: false,

        outFields: ["*"],

        renderer: {
            type: "simple",

            symbol: {
                type: "simple-marker",
                style: "circle",
                color: "#b85c16",
                size: 9,

                outline: {
                    color: "#ffffff",
                    width: 1.3
                }
            }
        },

        popupTemplate: {

            title: "{Project}",

            content: [
                {
                    type: "fields",

                    fieldInfos: [
                        {
                            fieldName: "Project",
                            label: "Project Name"
                        },
                        {
                            fieldName: "Housing_Type",
                            label: "Housing Type"
                        },
                        {
                            fieldName: "Address",
                            label: "Address"
                        },
                        {
                            fieldName: "City",
                            label: "City"
                        },
                        {
                            fieldName: "Island",
                            label: "Island"
                        },
                        {
                            fieldName: "Units",
                            label: "Reported Housing Units",
                            format: {
                                digitSeparator: true,
                                places: 0
                            }
                        },
                        {
                            fieldName: "Managing_A",
                            label: "Managing Agency"
                        },
                        {
                            fieldName: "Telephone",
                            label: "Telephone"
                        },
                        {
                            fieldName: "Web_Email",
                            label: "Website or Email"
                        },
                        {
                            fieldName: "St_House",
                            label: "House District"
                        },
                        {
                            fieldName: "St_Senate",
                            label: "Senate District"
                        },
                        {
                            fieldName: "Source",
                            label: "Data Source"
                        },
                        {
                            fieldName: "Data_Date",
                            label: "Data Date"
                        }
                    ]
                },
                {
                    type: "text",
                    text: "Historical HHFDC inventory from February 2023. Contact the managing agency to confirm current availability, eligibility, and rental information."
                }
            ]
        }
    });
}


// =========================================
// INITIALIZE ESRI ARCGIS MAP
// =========================================

async function initializeMap() {

    if (initialized || initializing) {
        return;
    }

    initializing = true;

    footer.textContent = "Loading interactive map...";

    try {

        await Promise.race([
            customElements.whenDefined("arcgis-map"),

            new Promise((_, reject) => {
                setTimeout(() => {
                    reject(
                        new Error("ArcGIS SDK loading timed out.")
                    );
                }, 20000);
            })
        ]);

        const GeoJSONLayer = await $arcgis.import(
            "@arcgis/core/layers/GeoJSONLayer.js"
        );

        arcgisMap = document.createElement("arcgis-map");

        arcgisMap.setAttribute("basemap", "topo");
        arcgisMap.setAttribute("center", "-157.5,20.9");
        arcgisMap.setAttribute("zoom", "7");

        arcgisMap.style.display = "block";
        arcgisMap.style.width = "100%";
        arcgisMap.style.height = "100%";
        arcgisMap.style.position = "absolute";
        arcgisMap.style.inset = "0";

        // Zoom controls
        const zoom = document.createElement("arcgis-zoom");

        zoom.setAttribute("slot", "top-left");

        arcgisMap.appendChild(zoom);

        // Topographic / Satellite toggle
        const basemapToggle = document.createElement(
            "arcgis-basemap-toggle"
        );

        basemapToggle.setAttribute("slot", "top-right");
        basemapToggle.setAttribute("next-basemap", "hybrid");

        arcgisMap.appendChild(basemapToggle);

        // Map container layout
        mapContainer.style.flex = "1";
        mapContainer.style.position = "relative";
        mapContainer.style.minHeight = "300px";
        mapContainer.style.width = "100%";
        mapContainer.style.overflow = "hidden";
        mapContainer.style.borderRadius = "12px";

        mapContainer.replaceChildren(arcgisMap);

        await arcgisMap.viewOnReady();

        footer.textContent = "Loading legislative district boundaries...";

        houseLayer = createDistrictLayer(
            GeoJSONLayer,
            "house"
        );

        senateLayer = createDistrictLayer(
            GeoJSONLayer,
            "senate"
        );

        arcgisMap.map.addMany([
            houseLayer,
            senateLayer
        ]);

        await Promise.all([
            houseLayer.load(),
            senateLayer.load()
        ]);

        districtSelector.disabled = false;
        districtSelector.value = "house";

        // Load affordable housing independently
        footer.textContent = "Loading affordable housing locations...";

        housingToggle.checked = false;
        housingToggle.disabled = true;
        housingLegend.hidden = true;

        try {

            housingLayer = createHousingLayer(GeoJSONLayer);

            arcgisMap.map.add(housingLayer);

            await housingLayer.load();

            housingToggle.disabled = false;

        } catch (housingError) {

            console.error(
                "Housing layer error:",
                housingError
            );

            if (housingLayer) {
                arcgisMap.map.remove(housingLayer);
            }

            housingLayer = null;
            housingToggle.disabled = true;
        }

        initialized = true;

        updateMapFooter();

    } catch (error) {

        console.error("ArcGIS map error:", error);

        footer.textContent =
            "Unable to load the map or district boundaries. Please try again.";

        districtSelector.disabled = true;
        housingToggle.disabled = true;
        housingLegend.hidden = true;

        if (arcgisMap) {
            arcgisMap.remove();
            arcgisMap = null;
        }

        houseLayer = null;
        senateLayer = null;
        housingLayer = null;

    } finally {

        initializing = false;
    }
}


// =========================================
// UPDATE MAP INFORMATION
// =========================================

function updateMapFooter() {

    const isHouse = districtSelector.value === "house";

    let message = isHouse
        ? "Showing 51 House districts."
        : "Showing 25 Senate districts.";

    message += " Select a district to view its information.";

    if (housingLayer && housingLayer.visible) {

        message +=
            " Showing 313 affordable housing inventory locations.";

    } else if (!housingLayer) {

        message +=
            " Housing location layer is unavailable.";
    }

    footer.textContent = message;
}


// =========================================
// SWITCH DISTRICT LAYERS
// =========================================

function switchDistrictLayer() {

    if (!houseLayer || !senateLayer) {
        return;
    }

    const selectedType = districtSelector.value;

    houseLayer.visible = selectedType === "house";
    senateLayer.visible = selectedType === "senate";

    if (arcgisMap?.view) {
        arcgisMap.view.closePopup();
    }

    updateMapFooter();
}


// =========================================
// TOGGLE AFFORDABLE HOUSING
// =========================================

function toggleHousingLayer() {

    if (!housingLayer) {
        return;
    }

    housingLayer.visible = housingToggle.checked;

    housingLegend.hidden = !housingToggle.checked;

    if (arcgisMap?.view) {
        arcgisMap.view.closePopup();
    }

    updateMapFooter();
}


// =========================================
// DISPLAY INTERACTIVE MAP
// =========================================

function showMap() {

    chatArea.style.display = "none";
    promptArea.style.display = "none";

    mapSection.hidden = false;
    mapSection.style.display = "flex";
    mapSection.style.flex = "1";
    mapSection.style.flexDirection = "column";
    mapSection.style.minHeight = "0";
    mapSection.style.padding = "20px";
    mapSection.style.gap = "12px";

    mapButton.setAttribute("aria-expanded", "true");
    mapButton.classList.add("active");

    initializeMap();
}


// =========================================
// RETURN TO CHATBOT
// =========================================

function showChat() {

    mapSection.hidden = true;
    mapSection.style.display = "none";

    chatArea.style.display = "";
    promptArea.style.display = "";

    mapButton.setAttribute("aria-expanded", "false");
    mapButton.classList.remove("active");
}


// =========================================
// EVENT LISTENERS
// =========================================

mapButton.addEventListener("click", showMap);

backButton.addEventListener("click", showChat);

newChatButton.addEventListener("click", showChat);

districtSelector.addEventListener(
    "change",
    switchDistrictLayer
);

housingToggle.addEventListener(
    "change",
    toggleHousingLayer
);

history.addEventListener("click", (event) => {

    if (event.target.closest(".history-open")) {
        showChat();
    }

});


// Display chatbot when the website first opens
showChat();