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
    computer("state")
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

  /// Tippt auf den Knopf, bis die nächste Ansicht da ist. Dass der Knopf fehlt, genügt nicht: Auf einem ausgelasteten Mac ist er manchmal nur kurz nicht zu finden. Bricht iOS einen Fingertipp ab, tippt auch ein Mensch noch einmal, und das Protokoll nennt es. Kam er an und nichts geschah, oder kam gar nichts an, ist der Test rot.
  private func tap(_ app: XCUIApplication, _ name: String, until next: XCUIElement, within timeout: TimeInterval) -> Bool {
    for _ in 1...3 {
      // Das Protokoll nennt nur Punkte auf dem Bildschirm. Weicht der Knopf dort von der Seite ab, hat Safari sie gerade verschoben.
      let button = app.buttons[name].firstMatch
      computer("touching")
      tap(app, name)
      if next.waitForExistence(timeout: timeout) { computer("touched"); return true }
      computer("picture", "tipp-ohne-wirkung")
      step("ein Fingertipp auf „\(name)“ blieb ohne Wirkung, Knopf \(button.frame), Seite \(app.webViews.firstMatch.frame)")
      computer("lost")
    }
    return false
  }

  private func pairInSafari() {
    let next = safari.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "Ich verbinde dich", "Vergleiche die Zahl")).firstMatch
    must(safari, safari.buttons["Handy koppeln"].firstMatch.waitForExistence(timeout: Self.patience), "Diesen Knopf gibt es nicht: Handy koppeln")
    // Ein Mensch tippt auf eine geladene Seite. Der Rechner wartet auf ihre Meldung, und bleibt sie aus, tippt der Test nicht.
    computer("ready")
    if tap(safari, "Handy koppeln", until: next, within: 30) { return }
    // Reagiert die Seite auf „Abbrechen“, lebt sie, und nur das Koppeln ging nicht.
    let cancel = safari.buttons["Abbrechen"].firstMatch
    if cancel.exists { cancel.tap() }
    step("die Seite \(any(safari, containing: "Kopple dein Handy").waitForExistence(timeout: 30) ? "reagiert auf „Abbrechen“" : "reagiert auch auf „Abbrechen“ nicht")")
    fail(safari, "Der Knopf reagiert nicht: Handy koppeln")
  }

  /// Liest die sechsstellige Zahl und lässt sie am Rechner vergleichen und bestätigen.
  private func confirmNumber(_ app: XCUIApplication) {
    see(app, "Vergleiche die Zahl")
    let number = app.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "[0-9]{3}.?[0-9]{3}")).firstMatch
    must(app, number.waitForExistence(timeout: Self.patience), "Die Zahl fehlt")
    computer("accept", number.label)
  }

  func testVomScannenBisZumEntfernen() {
    computer("open")
    must(safari, safari.wait(for: .runningForeground, timeout: Self.patience), "Safari öffnet sich nicht")
    see(safari, "Kopple dein Handy")
    computer("touching")
    computer("scan")
    pairInSafari()
    confirmNumber(safari)
    see(safari, "Geschafft, wir sind verbunden")
    step("in Safari gekoppelt")
    computer("picture", "anleitung")
    // Safari und die App teilen keinen Speicher. Die App übernimmt die Kopplung mit dem Code aus der Adresse.
    addToHomeScreen()
    step("auf den Startbildschirm gelegt")
    openFromHomeScreen()
    seeChat()
    step("vom Startbildschirm geöffnet und ohne eine Frage verbunden")
    computer("picture", "gespraech")
    chatField.tap()
    sleep(1)
    computer("picture", "tastatur")
    home.terminate()
    openFromHomeScreen()
    seeChat()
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
    allowNotifications()
    computer("remove")
    home.terminate()
    openFromHomeScreen()
    see(home, "Dein Rechner antwortet nicht")
    step("am Rechner entfernt, kein Zugriff mehr")
  }

  /// Das Eingabefeld im Gespräch gibt es nur, wenn die App verbunden ist. Der Titel der Seite heißt schon vorher so.
  private var chatField: XCUIElement { home.descendants(matching: .any).matching(NSPredicate(format: "elementType == %d OR elementType == %d", XCUIElement.ElementType.textView.rawValue, XCUIElement.ElementType.textField.rawValue)).firstMatch }
  private func seeChat() { must(home, chatField.waitForExistence(timeout: Self.patience), "Die App ist nicht verbunden") }

  /// Rollt langsam, bis das Element mitten im Bild ruht. Fragt man Apples Werkzeug mitten im Rollen, ob es antippbar ist, bricht es den Test ab.
  private func bringIntoView(_ element: XCUIElement) {
    let height = home.windows.firstMatch.frame.height
    for _ in 1...8 {
      for _ in 1...10 { let before = element.frame; usleep(400_000); if element.frame == before { break } }
      let middle = element.frame.midY
      if middle > height * 0.25 && middle < height * 0.85 { return }
      if middle < height * 0.25 { home.swipeDown(velocity: .slow) } else { home.swipeUp(velocity: .slow) }
    }
  }

  /// Nur eine App auf dem Startbildschirm darf danach fragen. Ob sie es darf, entscheidet das iPhone auch anhand der Angaben, mit denen sie abgelegt wurde.
  private func allowNotifications() {
    let overview = home.links.matching(NSPredicate(format: "label CONTAINS %@", "Übersicht")).firstMatch
    must(home, tap(home, "Navigation öffnen", until: overview, within: Self.patience), "Die Übersicht fehlt im Menü")
    sleep(1)
    overview.tap()
    let yes = home.buttons["Ja, bitte"].firstMatch
    must(home, yes.waitForExistence(timeout: Self.patience), "Die Frage nach den Benachrichtigungen fehlt")
    bringIntoView(yes)
    computer("picture", "benachrichtigungen")
    yes.tap()
    let allow = springboard.buttons["Erlauben"].firstMatch
    must(home, allow.waitForExistence(timeout: Self.patience), "Das iPhone fragt nicht, ob Benachrichtigungen erlaubt sind")
    computer("picture", "erlauben")
    allow.tap()
    // Die Anmeldung bei Apple antwortet im Simulator nicht immer. Das Protokoll nennt es, denn dafür kann die App nichts.
    let on = any(home, containing: "Ich melde mich auf diesem Handy").waitForExistence(timeout: 30)
    step("Benachrichtigungen erlaubt, \(on ? "und angemeldet" : "ohne Antwort von Apple")")
  }

  private func addToHomeScreen() {
    // Je nach iOS steht „Teilen“ gleich in der Leiste oder im Menü daneben.
    if !safari.buttons["ShareButton"].firstMatch.waitForExistence(timeout: 8) { tap(safari, "MoreMenuButton"); sleep(2); computer("picture", "menue") }
    tap(safari, "ShareButton")
    let entry = safari.cells["Zum Home-Bildschirm"].firstMatch
    must(safari, safari.cells["Kopieren"].firstMatch.waitForExistence(timeout: Self.patience), "Das Teilen-Menü geht nicht auf")
    sleep(1)
    computer("picture", "teilen")
    // Genau der Weg aus der Anleitung.
    let more = safari.buttons["Mehr anzeigen"].exists ? safari.buttons["Mehr anzeigen"].firstMatch : safari.cells["Mehr anzeigen"].firstMatch
    if !entry.isHittable && more.exists { more.tap(); sleep(2); computer("picture", "mehr") } else { step("„Mehr anzeigen“ gab es nicht") }
    if !entry.isHittable { step("„Zum Home-Bildschirm“ war erst nach dem Wischen zu sehen") }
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
