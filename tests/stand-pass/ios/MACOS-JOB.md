# The macOS job of the iOS kit (kit-ios-target-2112)

The iOS shards of the stand-pass kit on a macOS runner (CPO 874, tests-parallel-2112 step 4). A job TEMPLATE for the
workflow of the runner repository (`docs/product-handoff/tests-parallel-ci-2112.md`: 5 macOS jobs at once on the free plan
of a public repository). Each job:

1. builds the Debug simulator build of the app the way the `ios-sim-walk` job of `codemagic.yaml` on the native branch
   does (`xcodebuild -configuration Debug -sdk iphonesimulator`, unsigned), or, in the public runner repository that holds
   no app source, fetches the zipped `App.app` of the build under test (`IOS_SIM_APP_URL`, `IOS_SIM_APP_KEY`);
2. creates and boots a simulator of its own and installs the app;
3. starts Appium with the XCUITest driver (the WebdriverIO client of `tests/stand-pass/ios/appium.ts`);
4. runs ONE shard: `node scripts/screen-cases-ios.mjs --shard i/5`, its own fresh studio (`scripts/stand-fill/pairs.mjs`
   ensurePair), its seconds printed;
5. uploads the shots and the evidence.

Keys: only from the runner env, filled from the repository secrets by name; this file holds no value. The fresh-account
helper (`scripts/stand-fill/api.mjs` loadConfig) reads the five stand names below. The account files go to `RUNNER_TEMP`
(`IZZI_SECRETS_DIR`), never into the uploaded folder.

Paste the block under `jobs:` of the workflow. (The lock of `tests/stand-pass`, `scripts/standPassLock.test.mjs`, lets
the folder hold specs, helpers, the config, docs and the map only: so the template is this document, not a `.yml` file.)

```yaml
ios-kit:
  name: iOS kit, shard ${{ matrix.shard }} of 5
  runs-on: macos-26
  timeout-minutes: 90
  strategy:
    fail-fast: false
    max-parallel: 5
    matrix:
      shard: [1, 2, 3, 4, 5]
  env:
    SHARDS: 5
    IOS_BUNDLE_ID: pw.izzi.crm
    APPIUM_URL: http://127.0.0.1:4723
    IZZI_SECRETS_DIR: ${{ runner.temp }}/izzi-secrets
    STAGING_WORKER_URL: ${{ secrets.STAGING_WORKER_URL }}
    STAGING_SUPABASE_URL: ${{ secrets.STAGING_SUPABASE_URL }}
    STAGING_SUPABASE_ANON_KEY: ${{ secrets.STAGING_SUPABASE_ANON_KEY }}
    STAGING_SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.STAGING_SUPABASE_SERVICE_ROLE_KEY }}
    TEST_CLEANUP_TOKEN: ${{ secrets.TEST_CLEANUP_TOKEN }}
  steps:
    - uses: actions/checkout@v4

    - uses: actions/setup-node@v4
      with:
        node-version: 22

    - name: Install npm dependencies
      run: npm ci --no-audit --no-fund

    - name: The Debug simulator build (built from the source, or the build under test fetched)
      env:
        IOS_SIM_APP_URL: ${{ secrets.IOS_SIM_APP_URL }}
        IOS_SIM_APP_KEY: ${{ secrets.IOS_SIM_APP_KEY }}
      run: |
        set -euo pipefail
        mkdir -p build/sim
        if [ -d ios/App/App.xcodeproj ]; then
          npx vite build --mode native
          npx cap sync ios
          xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
            -destination 'generic/platform=iOS Simulator' -derivedDataPath build/sim \
            CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
        else
          if [ -z "${IOS_SIM_APP_URL:-}" ]; then echo "ios kit: no app source and no IOS_SIM_APP_URL"; exit 1; fi
          curl -fsSL -H "Authorization: Bearer ${IOS_SIM_APP_KEY}" -o build/sim/App.zip "$IOS_SIM_APP_URL"
          ditto -x -k build/sim/App.zip build/sim/Build/Products/Debug-iphonesimulator
        fi
        app="$(find build/sim/Build/Products -maxdepth 2 -name 'App.app' -print -quit)"
        if [ -z "$app" ]; then echo "ios kit: no App.app"; exit 1; fi
        echo "IOS_APP_PATH=$PWD/$app" >> "$GITHUB_ENV"

    - name: Boot a simulator of its own and install the app
      run: |
        set -euo pipefail
        runtime="$(xcrun simctl list runtimes available -j | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s).runtimes.filter(x=>x.platform==="iOS"||/iOS/.test(x.name)).sort((a,b)=>a.version.localeCompare(b.version,undefined,{numeric:true})).pop();console.log(r.identifier)})')"
        udid="$(xcrun simctl create "izzi-kit-${{ matrix.shard }}" "iPhone 16" "$runtime")"
        xcrun simctl boot "$udid"
        xcrun simctl bootstatus "$udid" -b
        xcrun simctl install "$udid" "$IOS_APP_PATH"
        for svc in camera microphone photos; do xcrun simctl privacy "$udid" grant "$svc" "$IOS_BUNDLE_ID" || true; done
        echo "IOS_UDID=$udid" >> "$GITHUB_ENV"

    - name: Start Appium with the XCUITest driver
      run: |
        set -euo pipefail
        npm i -g appium@2 --no-audit --no-fund
        appium driver install xcuitest
        npm i --no-save --no-audit --no-fund webdriverio@9
        mkdir -p build/ios-kit
        nohup appium --address 127.0.0.1 --port 4723 --log-no-colors > build/ios-kit/appium.log 2>&1 &
        for i in $(seq 1 60); do curl -fs "$APPIUM_URL/status" > /dev/null && break; sleep 2; done
        curl -fs "$APPIUM_URL/status" > /dev/null

    - name: Run shard ${{ matrix.shard }} of the kit
      run: node scripts/screen-cases-ios.mjs --udid "$IOS_UDID" --shard "${{ matrix.shard }}/$SHARDS" --out build/ios-kit/run

    - name: Upload the shots and the evidence
      if: always()
      uses: actions/upload-artifact@v4
      with:
        name: ios-kit-shard-${{ matrix.shard }}
        if-no-files-found: warn
        path: |
          build/ios-kit/run/shard-*/evidence/*.png
          build/ios-kit/run/shard-*/evidence/*.json
          build/ios-kit/run/shard-*/run.log
          build/ios-kit/appium.log

    - name: Shut the simulator down
      if: always()
      run: |
        if [ -n "${IOS_UDID:-}" ]; then xcrun simctl shutdown "$IOS_UDID" || true; xcrun simctl delete "$IOS_UDID" || true; fi
```
