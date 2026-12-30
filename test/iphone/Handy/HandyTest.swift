import XCTest

/// Bedient das iPhone wie ein Finger. Den Rechner daneben bedient `test/e2e/iphone.e2e.ts`, `computer` bittet ihn darum.
final class HandyTest: XCTestCase {
  private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  /// Die App auf dem Startbildschirm. Für iOS sind alle solchen Apps dasselbe Programm.
  private let home = XCUIApplication(bundleIdentifier: "com.apple.webapp")
  private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  /// So lange darf ein Schritt dauern. Die Macs von GitHub sind klein, dort braucht iOS für ein Menü schon einmal eine halbe Minute.
  private static let patience: TimeInterval = 90

  override func setUp() { continueAfterFailure = false }

  /// Bittet den Rechner um einen Handgriff und wartet, bis er getan ist.
  private func computer(_ act: String, _ text: String = "") {
    let url = URL(string: ProcessInfo.processInfo.environment["RECHNER"]!)!.appendingPathComponent(act)
    var request = URLRequest(url: url, timeoutInterval: 60)
    request.httpMethod = "POST"
    request.httpBody = try! JSONSerialization.data(withJSONObject: ["text": text])
    let done = expectation(description: act)
    var status = 0
    URLSession.shared.dataTask(with: request) { _, response, _ in
      status = (response as? HTTPURLResponse)?.statusCode ?? 0
      done.fulfill()
    }.resume()
    wait(for: [done], timeout: 65)
    XCTAssertEqual(status, 200, "Der Rechner hat „\(act)“ nicht geschafft.")
  }

  private func step(_ text: String) { print("SCHRITT \(text)") }

  private func any(_ app: XCUIApplication, containing text: String) -> XCUIElement {
    app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
  }

  private func see(_ app: XCUIApplication, _ text: String, _ timeout: TimeInterval = patience) {
    if !any(app, containing: text).waitForExistence(timeout: timeout) { fail(app, "Nicht zu sehen: \(text)") }
  }

  /// Nennt, was stattdessen auf dem Bildschirm steht. Nie die Adresse, denn darin steckt beim Koppeln das Geheimnis.
  private func fail(_ app: XCUIApplication, _ text: String) {
    // Zuerst das Bild: Hängt die App, dauert schon die Frage nach ihrem Text zu lange.
    computer("picture", "fehler")
    let shown = app.webViews.firstMatch.staticTexts.allElementsBoundByIndex.prefix(40).map(\.label).filter { !$0.contains("#") }
    XCTFail("\(text). Dort steht: \(shown.joined(separator: " | "))")
  }

  private func must(_ app: XCUIApplication, _ fine: Bool, _ text: String) { if !fine { fail(app, text) } }

  private func tap(_ app: XCUIApplication, _ name: String, _ timeout: TimeInterval = patience) {
    let button = app.buttons[name].firstMatch
    if !button.waitForExistence(timeout: timeout) { fail(app, "Diesen Knopf gibt es nicht: \(name)") }
    // Rutscht die Seite beim Laden noch, träfe der Finger daneben.
    for _ in 1...10 { let before = button.frame; usleep(400_000); if button.frame == before { break } }
    button.tap()
  }

  /// Tippt, bis die Seite reagiert. Kam ein Fingertipp nicht an, tippt auch ein Mensch noch einmal, und das Protokoll nennt es.
  private func press(_ app: XCUIApplication, _ name: String) {
    let button = app.buttons[name].firstMatch
    for _ in 1...3 {
      tap(app, name)
      if button.waitForNonExistence(timeout: 15) { return }
      computer("picture", "tipp-ohne-wirkung")
      step("ein Fingertipp auf „\(name)“ blieb ohne Wirkung")
    }
    fail(app, "Der Knopf reagiert nicht: \(name)")
  }

  /// Liest die sechsstellige Zahl und lässt sie am Rechner vergleichen und bestätigen.
  private func confirmNumber(_ app: XCUIApplication) {
    see(app, "Vergleiche die Zahl")
    let number = app.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "[0-9]{3}.?[0-9]{3}")).firstMatch
    must(app, number.waitForExistence(timeout: Self.patience), "Die Zahl fehlt")
    computer("accept", number.label)
    see(app, "Gespräch")
  }

  func test1Safari() {
    computer("open")
    must(safari, safari.wait(for: .runningForeground, timeout: Self.patience), "Safari öffnet sich nicht")
    see(safari, "Kopple dein Handy")
    computer("scan")
    press(safari, "Handy koppeln")
    confirmNumber(safari)
    step("in Safari gekoppelt")
    computer("remove")
    computer("open")
    see(safari, "Dein Rechner antwortet nicht")
    step("entfernt, kein Zugriff mehr")
  }

  func test2HomeScreen() {
    computer("open")
    must(safari, safari.wait(for: .runningForeground, timeout: Self.patience), "Safari öffnet sich nicht")
    addToHomeScreen()
    step("auf den Startbildschirm gelegt")

    // Safari und die App teilen keinen Speicher, nur die Zwischenablage.
    computer("scan")
    press(safari, "Code kopieren")
    see(safari, "Der Code ist kopiert")
    openFromHomeScreen()
    see(home, "Kopple dein Handy")
    step("vom Startbildschirm geöffnet, noch nicht gekoppelt")
    computer("watch", "einsetzen")
    pasteCode()
    press(home, "Handy koppeln")
    confirmNumber(home)
    step("in der App gekoppelt")
    computer("picture", "gespraech")
    let field = home.textViews.firstMatch.exists ? home.textViews.firstMatch : home.textFields.firstMatch
    field.tap()
    sleep(1)
    computer("picture", "tastatur")
    home.terminate()
    openFromHomeScreen()
    see(home, "Gespräch")
    step("App beendet und neu geöffnet, noch gekoppelt")
    let start = Date()
    computer("disconnect"); sleep(3); computer("reconnect")
    computer("write", "Funkloch vorbei.")
    see(home, "Funkloch vorbei.", 45)
    step("Funkloch überstanden, neue Nachricht nach \(Int(Date().timeIntervalSince(start))) s von selbst da")
    XCUIDevice.shared.press(.home); sleep(4); openFromHomeScreen()
    computer("write", "Wieder im Vordergrund.")
    see(home, "Wieder im Vordergrund.", 45)
    step("aus dem Hintergrund zurück, von selbst aktuell")
    computer("remove")
    home.terminate()
    openFromHomeScreen()
    see(home, "Dein Rechner antwortet nicht")
    step("am Rechner entfernt, kein Zugriff mehr")
  }

  /// Das iPhone fragt nach, bevor eine Seite die Zwischenablage lesen darf: unter iOS 26 das System in einem eigenen Fenster, unter iOS 27 ein kleines Menü in der App. Solange das Fenster offen ist, antwortet die App auf keine Frage, deshalb kommt sie zuletzt dran.
  private func pasteCode() {
    let next = home.buttons["Handy koppeln"].firstMatch
    let allow = springboard.buttons["Einsetzen erlauben"].firstMatch
    let asked = [home.menuItems["Einsetzen"].firstMatch, home.buttons["Einsetzen"].firstMatch]
    for _ in 1...3 {
      tap(home, "Code einsetzen")
      if allow.waitForExistence(timeout: 12) { allow.tap(); if next.waitForExistence(timeout: Self.patience) { return } }
      let until = Date().addingTimeInterval(25)
      while Date() < until {
        if next.exists { return }
        if let paste = asked.first(where: { $0.exists }) { paste.tap(); if next.waitForExistence(timeout: 25) { return } }
        usleep(300_000)
      }
      step("ein Fingertipp auf „Code einsetzen“ blieb ohne Wirkung")
    }
    fail(home, "Das iPhone fragt nicht nach dem Einsetzen")
  }

  private func addToHomeScreen() {
    // Je nach iOS steht „Teilen“ gleich in der Leiste oder im Menü daneben.
    if !safari.buttons["ShareButton"].firstMatch.waitForExistence(timeout: 8) { tap(safari, "MoreMenuButton") }
    tap(safari, "ShareButton")
    let entry = safari.cells["Zum Home-Bildschirm"].firstMatch
    must(safari, safari.cells["Kopieren"].firstMatch.waitForExistence(timeout: Self.patience), "Das Teilen-Menü geht nicht auf")
    for _ in 1...4 where !entry.isHittable { safari.swipeUp() }
    entry.tap()
    let add = safari.buttons["Hinzufügen"].firstMatch
    must(safari, add.waitForExistence(timeout: Self.patience), "Es fehlt: Hinzufügen")
    expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: add)
    waitForExpectations(timeout: Self.patience)
    add.tap()
  }

  /// Tippt auf das Symbol wie der Nutzer.
  private func openFromHomeScreen() {
    XCUIDevice.shared.press(.home)
    let icon = springboard.icons["Belegritter"].firstMatch
    must(home, icon.waitForExistence(timeout: Self.patience), "Das Symbol fehlt auf dem Startbildschirm")
    for _ in 1...3 where !icon.isHittable { springboard.swipeLeft() }
    computer("listen")
    icon.tap()
    must(home, home.wait(for: .runningForeground, timeout: Self.patience), "Die App öffnet sich nicht als eigene App")
    // Fragt man die App, während sie lädt, hängt Apples Werkzeug auf einem langsamen Rechner minutenlang.
    computer("loaded")
  }

}
