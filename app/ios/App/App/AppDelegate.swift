import UIKit
import Capacitor
import AVFoundation
import AuthenticationServices

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // AMBIENT by default (2026-10-27). It follows the ringer switch and
        // mixes with whatever the person is already listening to, which is
        // right for interface sounds. It used to be .playback from launch,
        // which made every interface sound ignore the silent switch and let
        // the first one stop somebody's Spotify.
        //
        // Music still gets .playback: the page asks for it the moment a
        // preview starts (VinallNativePlugin.audioMode, driven by AudioMode in
        // assets/sound.js), so a preview is not muted by the silent switch.
        // There is no `audio` entry in UIBackgroundModes (removed 2026-11-13,
        // App Review 2.5.4): clips are 30-second previews, not persistent
        // audio, so playback stops when the app is backgrounded.
        //
        // Not activated here: activating at launch would interrupt whatever is
        // already playing just because the app opened.
        VinallAudio.apply("ambient")
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // A call, Siri or another app can deactivate the session while VINALL
        // is away; ambient is re-activated on the way back.
        VinallAudio.reactivate()
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}


/// Interface feel and the audio session, in one small plugin registered by
/// VinallViewController. Haptics keep PREPARED generators, so a slider detent
/// lands on the frame rather than a beat late, and offer soft/rigid and
/// selection, which @capacitor/haptics' impact() does not.
enum VinallAudio {
    static var current = ""
    static func reactivate() {
        guard current == "ambient" else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
    }
    static func apply(_ mode: String, force: Bool = false) {
        // force: the page re-asserts ambient before an interface sound, because
        // WebKit may have deactivated the shared session after a preview.
        guard mode != current || (force && mode == "ambient") else { return }
        let session = AVAudioSession.sharedInstance()
        do {
            if mode == "playback" {
                try session.setCategory(.playback, mode: .default)
            } else {
                try session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
                // Ambient has to be ACTIVE for interface sounds to be heard:
                // WebKit only activates the session for media elements, so
                // Web Audio rendered into an inactive ambient session and was
                // silent (measured on an iPhone 13 Pro: the engine running,
                // nothing audible). Activating a mixable ambient session
                // interrupts nobody, so this is safe at any time.
                try session.setActive(true)
            }
            current = mode
        } catch {
            CAPLog.print("VINALL: could not set the audio session to \(mode) — \(error)")
        }
    }
}

@objc(VinallNativePlugin)
public class VinallNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VinallNativePlugin"
    public let jsName = "VinallNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioMode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleSignIn", returnType: CAPPluginReturnPromise)
    ]

    private lazy var selection = UISelectionFeedbackGenerator()
    private lazy var notify = UINotificationFeedbackGenerator()
    private lazy var light = UIImpactFeedbackGenerator(style: .light)
    private lazy var soft = UIImpactFeedbackGenerator(style: .soft)
    private lazy var medium = UIImpactFeedbackGenerator(style: .medium)
    private lazy var heavy = UIImpactFeedbackGenerator(style: .heavy)
    private lazy var rigid = UIImpactFeedbackGenerator(style: .rigid)

    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "tap"
        DispatchQueue.main.async {
            switch kind {
            case "select":
                self.selection.selectionChanged(); self.selection.prepare()
            case "soft":
                self.soft.impactOccurred(intensity: 0.6); self.soft.prepare()
            case "press":
                self.medium.impactOccurred(intensity: 0.8); self.medium.prepare()
            case "good":
                self.notify.notificationOccurred(.success); self.notify.prepare()
            case "warn":
                self.notify.notificationOccurred(.warning); self.notify.prepare()
            case "bad":
                self.notify.notificationOccurred(.error); self.notify.prepare()
            case "big":
                self.heavy.impactOccurred()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.09) { self.rigid.impactOccurred(intensity: 0.7) }
            default:
                self.light.impactOccurred(intensity: 0.75); self.light.prepare()
            }
        }
        call.resolve()
    }

    @objc func audioMode(_ call: CAPPluginCall) {
        let mode = call.getString("mode") == "playback" ? "playback" : "ambient"
        let force = call.getBool("force") ?? false
        DispatchQueue.main.async { VinallAudio.apply(mode, force: force) }
        call.resolve(["mode": mode])
    }

    /// Sign in with Apple / Google from inside the app. supabase-js builds the
    /// provider URL (skipBrowserRedirect) and this opens it in the system's
    /// authentication sheet — not the webview, which Google refuses
    /// (`disallowed_useragent`), and not Safari, which has no way back. The
    /// sheet closes itself when Supabase redirects to `<scheme>://…` and the
    /// callback URL, tokens and all, comes back to the page. A scheme used
    /// only here needs no CFBundleURLTypes entry.
    private var authSession: ASWebAuthenticationSession?

    @objc func webAuth(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              let scheme = call.getString("scheme"), !scheme.isEmpty else {
            call.reject("url and scheme are required"); return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { cb, err in
                self.authSession = nil
                if let cb = cb { call.resolve(["url": cb.absoluteString]); return }
                if let e = err as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    call.resolve(["cancelled": true]); return
                }
                call.resolve(["error": err?.localizedDescription ?? "sign-in failed"])
            }
            session.presentationContextProvider = self
            // Shares Safari's cookies, so somebody already signed in to Google
            // or Apple there is one tap from done.
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            if !session.start() {
                self.authSession = nil
                call.resolve(["error": "could not open the sign-in sheet"])
            }
        }
    }

    /// Sign in with Apple, natively (2026-12-06). Apple's own sheet rises over
    /// VINALL: no browser page behind it, which is how the web flow in
    /// ASWebAuthenticationSession looked. The page sends the SHA-256 of a
    /// nonce it keeps; Apple signs an identity token carrying that hash; the
    /// page hands token + raw nonce to Supabase (signInWithIdToken), which
    /// checks Apple's signature, the audience (this bundle id) and the nonce.
    /// Nothing secret lives here. Same Apple team as the web Services ID, so
    /// Apple's user id — and therefore the Supabase account — is the same one
    /// whichever way somebody signed in before.
    /// Apple gives the name and email only the first time somebody authorises
    /// the app; they come back to the page, which keeps the name.
    private var appleCall: CAPPluginCall?
    private var appleController: ASAuthorizationController?

    @objc func appleSignIn(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), !nonce.isEmpty else { call.reject("nonce is required"); return }
        DispatchQueue.main.async {
            if self.appleCall != nil { call.resolve(["error": "A sign-in is already open."]); return }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.appleCall = call
            self.appleController = controller
            controller.performRequests()
        }
    }

    private func finishApple(_ result: [String: Any]) {
        let call = appleCall
        appleCall = nil; appleController = nil
        call?.resolve(result)
    }
}

extension VinallNativePlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = cred.identityToken, let token = String(data: data, encoding: .utf8) else {
            finishApple(["error": "Apple did not send an identity token."]); return
        }
        var out: [String: Any] = ["idToken": token, "user": cred.user]
        if let given = cred.fullName?.givenName { out["givenName"] = given }
        if let family = cred.fullName?.familyName { out["familyName"] = family }
        if let email = cred.email { out["email"] = email }
        finishApple(out)
    }
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let code = (error as? ASAuthorizationError)?.code
        if code == .canceled { finishApple(["cancelled": true]); return }
        // .unknown (1000) is what a binary without the Sign in with Apple
        // entitlement, or a device without an Apple ID, gets: the page falls
        // back to the web flow rather than dead-ending.
        finishApple(["error": error.localizedDescription, "code": (error as NSError).code, "fallback": code == .unknown || code == .notHandled])
    }
}

extension VinallNativePlugin: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}

/// The app's root view controller (Main.storyboard). It exists only to
/// register the plugin above, which is local code rather than an npm package.
class VinallViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(VinallNativePlugin())
    }
}
