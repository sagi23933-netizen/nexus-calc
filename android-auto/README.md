# Zeekr Self for Android Auto

A black Zeekr 7GT on a 3D copy of the road you are really on, with navigation. Everything on screen comes from live data; there is no demo mode.

- **Speed**: from the car (`CarHardwareManager`), otherwise GPS.
- **Traffic**: the number of cars on screen follows the measured speed of the road (TomTom Flow, free key). Without a measurement there are no cars and the screen says so.
- **Navigation**: search, routes, alternatives, traffic delays, lanes, charging stations and incidents from TomTom with your own key; Hebrew voice from the phone's speech engine.
- **Road**: bends, lanes, junctions, buildings, lights, crossings and names around the car's position from OpenStreetMap (Overpass and OpenFreeMap, no key).
- **Light and weather**: Israel time with the real sun and moon position; Open-Meteo for cloud, rain, fog and wind.

`web/` is the three.js engine, `app/` the Kotlin shell that puts it on the car's navigation surface.

## Build

    ./gradlew assembleRelease bundleDriveRelease testDriveReleaseUnitTest    # also bundles web/
    cd web && npm test && npm run dev                # engine alone; it needs a position and a key pushed in from the console

For a release signature add `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); otherwise the debug key is used.

## In the car

Two builds, because Android Auto treats them differently:

- `drive`: the navigation surface, with real speed. Android Auto lists Car App Library apps in a real car only when installed from a trusted store, so use Play internal app sharing or an internal test track. "Unknown sources" does not cover them.
- `parked`: a game screen (`CAR_LAUNCHER`, Android 15+) for the car's screen while it stands still. Android Auto closes it when the car moves; on the phone the same app keeps working while driving.

Credits and licences: `web/public/credits.txt`. Not affiliated with Zeekr; the car is rebuilt from photographs, not from factory data.
