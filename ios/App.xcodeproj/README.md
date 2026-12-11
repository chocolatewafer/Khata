Not an Xcode project. Open `ios/App/App.xcodeproj` instead.

Expo's build tool only looks for schemes in `ios/*.xcodeproj`, while Capacitor keeps the project one folder
deeper. This folder exists so `eas build` accepts the app; the real build runs `.eas/build/ios-unsigned.yml`.
