# Nexus Drive for Android Auto

A black Zeekr 7GT driving through a 3D world that follows the real one.

- **Speed**: from the car (`CarHardwareManager`), otherwise GPS.
- **Traffic**: the number of cars on screen follows the measured speed of the road (TomTom Flow, free key). Without a key it is an estimate, and labelled as one.
- **Road**: name, limit, lanes and bends from OpenStreetMap.
- **Light and weather**: Israel time with the real sun and moon position; Open-Meteo for cloud, rain, fog and wind.

`web/` is the three.js engine, `app/` the Kotlin shell that puts it on the car's navigation surface.

## Build

    ./gradlew assembleRelease testReleaseUnitTest    # also bundles web/
    cd web && npm test && npm run dev                # engine alone, demo mode

For a release signature add `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); otherwise the debug key is used.

## In the car

Android Auto hides apps that did not come from Play. In its settings tap *Version* until developer mode opens, then ⋮ > Developer settings > Unknown sources. Some cars still refuse; installing through a Play internal test track avoids that.

Credits and licences: `web/public/credits.txt`. Not affiliated with Zeekr; the car is rebuilt from photographs, not from factory data.
