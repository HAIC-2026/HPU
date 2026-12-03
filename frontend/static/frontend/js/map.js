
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

let initialized = false;
let initializing = false;

let arcgisMap = null;
let houseLayer = null;
let senateLayer = null;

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

        // District boundary appearance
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

        // District number labels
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

        // District information popup
        popupTemplate: {

            title: `${districtType} District {${numberField}}`,

            content: [{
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
                        label: "County"
                    }
                ]
            }]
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

        // Import ArcGIS GeoJSON support
        const GeoJSONLayer = await $arcgis.import(
            "@arcgis/core/layers/GeoJSONLayer.js"
        );

        // Create ArcGIS map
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

        // Wait for the ArcGIS map to become ready
        await arcgisMap.viewOnReady();

        footer.textContent = "Loading legislative district boundaries...";

        // Create legislative district layers
        houseLayer = createDistrictLayer(
            GeoJSONLayer,
            "house"
        );

        senateLayer = createDistrictLayer(
            GeoJSONLayer,
            "senate"
        );

        // Add both layers to the map
        arcgisMap.map.addMany([
            houseLayer,
            senateLayer
        ]);

        // Confirm that both datasets load
        await Promise.all([
            houseLayer.load(),
            senateLayer.load()
        ]);

        // Enable district selection
        districtSelector.disabled = false;
        districtSelector.value = "house";

        initialized = true;

        footer.textContent =
            "Showing 51 House districts. Select a district to view its information.";

    } catch (error) {

        console.error("ArcGIS map error:", error);

        footer.textContent =
            "Unable to load the map or district boundaries. Please try again.";

        districtSelector.disabled = true;

        if (arcgisMap) {
            arcgisMap.remove();
            arcgisMap = null;
        }

    } finally {

        initializing = false;

    }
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

    if (selectedType === "house") {

        footer.textContent =
            "Showing 51 House districts. Select a district to view its information.";

    } else {

        footer.textContent =
            "Showing 25 Senate districts. Select a district to view its information.";

    }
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

history.addEventListener("click", (event) => {

    if (event.target.closest(".history-open")) {
        showChat();
    }

});

// Display chatbot when the website first opens
showChat();
