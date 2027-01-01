# Zeekr Self for Android Auto

A black Zeekr 7GT on a 3D copy of the road you are really on, with navigation. Everything on screen comes from live data; there is no demo mode.

- **Speed**: from the car (`CarHardwareManager`), otherwise GPS.
- **Traffic**: the number of cars on screen follows the measured speed of the road (TomTom Flow, free key). Without a measurement there are no cars and the screen says so.
- **Navigation**: search, routes, alternatives, traffic delays, lanes, charging stations and incidents from TomTom with your own key; Hebrew voice from the phone's speech engine.
- **Road**: bends, lanes, junctions, buildings, lights, crossings, road signs, direction signs (`destination`) and names around the car's position from OpenStreetMap (Overpass and OpenFreeMap, no key); real ground heights from the open Terrain Tiles.
- **Inside the app** (`npm run gov` refreshes it from data.gov.il): every junction with traffic lights and every street name in Israel. `scripts/names.mjs` adds the places on direction signs in three languages and about 2,000 mapped direction signs, so they show even when Overpass is slow.
- **Direction signs** are drawn to the measures of the Ministry of Transport's sign manual (2016). Their words come from the map, so a real sign may say something slightly different; a road without mapped signs shows the name of the next street instead.
- **Screen**: navigation in a column on the left, limit, speed and the next traffic light in the middle, the road sign always large at the top right with the small signs under it, time and weather in the free corner. One grid holds it all (see the head of `web/src/style.css`): equal margins and gaps, one top line, the turn panel and the big sign of one height. Turns are marked by standing chevrons in the world. The traffic light shows where the next one is, never its colour: no open data has that.
- **From above**: the same world as a city of light with the whole route in it; choosing a destination climbs up, starting dives back to the car.
- **Light and weather**: Israel time with the real sun and moon position; Open-Meteo for cloud, rain, fog and wind.

`web/` is the three.js engine, `app/` the Kotlin shell that puts it on the car's navigation surface.

## Build

    ./gradlew assembleRelease bundleDriveRelease testDriveReleaseUnitTest    # also bundles web/
    cd web && npm test && npm run dev                # engine alone; it needs a position and a key pushed in from the console

For a release signature add `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); otherwise the debug key is used.

## In the car

Two builds, because Android Auto treats them differently:

- `drive`: the navigation surface, with real speed. Touches on the car's screen reach the buttons in the picture, the next turn goes to the car's own displays, guidance goes on while another app is open, and letters are typed only while the car stands. Android Auto lists Car App Library apps in a real car only when the phone has Google Play on record as their installer; "Unknown sources" does not cover them. Google's own way is internal app sharing or an internal test track.
- `parked`: a game screen (`CAR_LAUNCHER`, Android 15+) for the car's screen while it stands still. Android Auto blocks it whenever the car is not in P; on the phone the same app keeps working while driving.

Credits and licences: `web/public/credits.txt`. Not affiliated with Zeekr; the car is rebuilt from photographs, not from factory data.
