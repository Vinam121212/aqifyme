"""Panel copy ported from the old app's details.py (tips per pollutant, explanations)."""

TIPS = {
    "pm2_5": ["Wear a well-fitted N95 outdoors — cloth and surgical masks don't stop PM2.5.",
              "Run a HEPA purifier in the room you sleep in.", "Avoid exercising near traffic, especially 7–10 AM and 6–10 PM."],
    "pm10": ["Keep windows shut on dusty, windy days.", "Damp-mop floors instead of sweeping, which re-suspends dust.",
             "Avoid construction zones and unpaved roads."],
    "nitrogen_dioxide": ["Walk or cycle on side streets rather than main roads.", "Keep car windows up and set AC to recirculate in traffic.",
                         "Ventilate the kitchen when cooking on gas."],
    "ozone": ["Ozone peaks on sunny afternoons — exercise in the early morning instead.",
              "Indoor levels are much lower than outdoors.", "People with asthma should keep relief inhalers close."],
    "carbon_monoxide": ["Never run generators, heaters or charcoal stoves in closed rooms.",
                        "Avoid long waits in congested traffic with windows open.", "Install a CO alarm if you use gas heating."],
    "sulphur_dioxide": ["Levels are highest near industrial areas and power plants.",
                        "People with asthma are especially sensitive — limit exertion downwind of industry."],
    "carbon_dioxide": ["Outdoor CO₂ isn't a direct health risk, but indoor CO₂ above ~1000 ppm causes drowsiness — ventilate rooms.",
                       "Use public transport, carpool, or EVs to cut emissions."],
    "dust": ["Desert dust events usually blow in from the west on windy days in April–June.",
             "Wear wrap-around glasses and a mask during dust storms."],
}

HOW_CALCULATED = ("CPCB's National AQI converts each pollutant into a 0–500 sub-index using 24-hour averages "
                  "(PM2.5, PM10, NO₂, SO₂) and 8-hour averages (CO, O₃), then takes the worst one. The US EPA AQI uses "
                  "different breakpoints and is usually higher for the same PM2.5.")
