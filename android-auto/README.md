# Zeekr Self for Android Auto

A black Zeekr 7GT driving through a 3D world that follows the real one.

- **Speed**: from the car (`CarHardwareManager`), otherwise GPS.
- **Traffic**: the number of cars on screen follows the measured speed of the road (TomTom Flow, free key). Without a key it is an estimate, and labelled as one.
- **Road**: name, limit, lanes and bends from OpenStreetMap.
- **Light and weather**: Israel time with the real sun and moon position; Open-Meteo for cloud, rain, fog and wind.

`web/` is the three.js engine, `app/` the Kotlin shell that puts it on the car's navigation surface.

## Build

    ./gradlew assembleRelease bundleDriveRelease testDriveReleaseUnitTest    # also bundles web/
    cd web && npm test && npm run dev                # engine alone; it needs a position and a key pushed in from the console

For a release signature add `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); otherwise the debug key is used.

## In the car

Two builds, because Android Auto treats them differently:

- `drive`: the navigation surface, with real speed. Android Auto lists Car App Library apps in a real car only when installed from a trusted store, so use Play internal app sharing or an internal test track. "Unknown sources" does not cover them.
- `parked`: a game screen (`CAR_LAUNCHER`, Android 15+) with a simulated drive under the real clock and weather. Android Auto closes it when the car moves.

Credits and licences: `web/public/credits.txt`. Not affiliated with Zeekr; the car is rebuilt from photographs, not from factory data.
