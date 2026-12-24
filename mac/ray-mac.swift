// Calendario y Recordatorios de macOS. Los datos llegan como argumentos.
import AppKit
import ApplicationServices
import EventKit
import Foundation

let args = Array(CommandLine.arguments.dropFirst())
let store = EKEventStore()

func salir(_ mensaje: String) -> Never {
    FileHandle.standardError.write((mensaje + "\n").data(using: .utf8)!)
    exit(1)
}
func fecha(_ texto: String) -> Date {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd'T'HH:mm"
    guard let d = f.date(from: texto) else { salir("Fecha no válida: \(texto)") }
    return d
}
func pedirAcceso(_ tipo: EKEntityType) {
    let espera = DispatchSemaphore(value: 0)
    var permitido = false
    let fin: (Bool, Error?) -> Void = { ok, _ in permitido = ok; espera.signal() }
    if tipo == .event { store.requestFullAccessToEvents(completion: fin) }
    else { store.requestFullAccessToReminders(completion: fin) }
    espera.wait()
    if !permitido { salir("Sin permiso. Actívalo en Ajustes del Sistema > Privacidad y seguridad.") }
}

// Apps donde un clic o una tecla puede ejecutar órdenes o tocar claves: ahí se pide "sí" antes.
let delicadas = ["com.apple.Terminal", "com.googlecode.iterm2", "com.mitchellh.ghostty", "dev.warp",
    "com.microsoft.VSCode", "com.anthropic", "com.openai", "com.apple.ScriptEditor2",
    "com.apple.systempreferences", "com.apple.keychainaccess", "com.apple.Passwords", "com.1password", "com.agilebits"]

func esDelicada(_ app: NSRunningApplication) -> Bool {
    delicadas.contains { app.bundleIdentifier?.hasPrefix($0) == true }
}
func appAlFrente() -> NSRunningApplication {
    if !AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary) {
        salir("Sin permiso de Accesibilidad.")
    }
    guard let app = NSWorkspace.shared.frontmostApplication, app.bundleIdentifier != nil else { salir("No hay ninguna app al frente.") }
    return app
}
func atributo(_ e: AXUIElement, _ nombre: String) -> CFTypeRef? {
    var valor: CFTypeRef?
    return AXUIElementCopyAttributeValue(e, nombre as CFString, &valor) == .success ? valor : nil
}
// Elementos pulsables de la ventana activa, con su nombre visible.
func pulsables(_ app: NSRunningApplication) -> [(String, AXUIElement)] {
    let raiz = AXUIElementCreateApplication(app.processIdentifier)
    // VS Code y otras apps Electron solo exponen sus botones si se les pide.
    AXUIElementSetAttributeValue(raiz, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    guard let ventana = atributo(raiz, kAXFocusedWindowAttribute) else { return [] }
    var cola = [ventana as! AXUIElement], lista: [(String, AXUIElement)] = [], vistos = 0
    while !cola.isEmpty && vistos < 3000 {
        let e = cola.removeFirst(); vistos += 1
        var acciones: CFArray?
        AXUIElementCopyActionNames(e, &acciones)
        if (acciones as? [String])?.contains(kAXPressAction) == true {
            let nombre = [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute]
                .compactMap { atributo(e, $0) as? String }.first { !$0.isEmpty }
            if let n = nombre { lista.append((String(n.prefix(80)), e)) }
        }
        cola += (atributo(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []
    }
    return lista
}
func teclear(_ codigo: CGKeyCode, _ texto: String? = nil, _ marcas: CGEventFlags = []) {
    for abajo in [true, false] {
        let ev = CGEvent(keyboardEventSource: nil, virtualKey: codigo, keyDown: abajo)
        ev?.flags = marcas
        if let t = texto { let u = Array(t.utf16); ev?.keyboardSetUnicodeString(stringLength: u.count, unicodeString: u) }
        ev?.post(tap: .cghidEventTap)
        usleep(8000)
    }
}

switch args.first {
case "captura" where args.count == 2:
    if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess(); salir("Sin permiso de Grabación de pantalla.") }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", "-m", "-t", "jpg", args[1]]
    try p.run(); p.waitUntilExit()
case "elementos":
    let app = appAlFrente()
    let datos: [String: Any] = ["app": app.localizedName ?? "", "delicada": esDelicada(app), "nombres": pulsables(app).map { $0.0 }]
    print(String(data: try JSONSerialization.data(withJSONObject: datos), encoding: .utf8)!)
case "pulsar" where args.count == 3:
    let app = appAlFrente()
    if app.localizedName != args[1] { salir("La app al frente cambió.") }
    guard let objetivo = pulsables(app).first(where: { $0.0 == args[2] }) else { salir("Ya no veo ese elemento.") }
    AXUIElementPerformAction(objetivo.1, kAXPressAction as CFString)
case "activa":
    let app = appAlFrente()
    let datos: [String: Any] = ["app": app.localizedName ?? "", "delicada": esDelicada(app)]
    print(String(data: try JSONSerialization.data(withJSONObject: datos), encoding: .utf8)!)
case "frente":
    print(appAlFrente().localizedName ?? "")
case "escribir" where args.count == 3:
    let app = appAlFrente()
    if app.localizedName != args[1] { salir("La app al frente cambió.") }
    // Sin saltos de línea ni caracteres de control: escribir nunca envía ni ejecuta nada.
    let texto = String(String.UnicodeScalarView(args[2].unicodeScalars.filter {
        !CharacterSet.controlCharacters.contains($0) && !CharacterSet.newlines.contains($0) }))
    // Una sola letra o número podría responder un aviso de la terminal o de un asistente.
    if esDelicada(app) && texto.count < 3 { salir("Texto demasiado corto para esa app.") }
    for c in texto { teclear(0, String(c)) }
case "tecla" where args.count == 3:
    if appAlFrente().localizedName != args[1] { salir("La app al frente cambió.") }
    // Una tecla o una combinación como "comando+mayus+p".
    let teclas: [String: CGKeyCode] = ["intro": 36, "tabulador": 48, "escape": 53, "espacio": 49, "borrar": 51,
        "arriba": 126, "abajo": 125, "izquierda": 123, "derecha": 124, "pagina_arriba": 116, "pagina_abajo": 121,
        "a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5, "h": 4, "i": 34, "j": 38, "k": 40, "l": 37,
        "m": 46, "n": 45, "o": 31, "p": 35, "q": 12, "r": 15, "s": 1, "t": 17, "u": 32, "v": 9, "w": 13,
        "x": 7, "y": 16, "z": 6, "0": 29, "1": 18, "2": 19, "3": 20, "4": 21, "5": 23, "6": 22, "7": 26, "8": 28, "9": 25]
    let modificadores: [String: CGEventFlags] = ["comando": .maskCommand, "mayus": .maskShift,
        "opcion": .maskAlternate, "control": .maskControl]
    var partes = args[2].lowercased().split(separator: "+").map(String.init)
    guard let ultima = partes.popLast(), let codigo = teclas[ultima] else { salir("Tecla no permitida.") }
    var marcas: CGEventFlags = []
    for p in partes {
        guard let m = modificadores[p] else { salir("Tecla no permitida.") }
        marcas.insert(m)
    }
    teclear(codigo, nil, marcas)
case "agenda" where args.count == 3:
    pedirAcceso(.event)
    let filtro = store.predicateForEvents(withStart: fecha(args[1]), end: fecha(args[2]), calendars: nil)
    let f = ISO8601DateFormatter()
    f.timeZone = .current
    let lista: [[String: Any]] = store.events(matching: filtro)
        .sorted { $0.startDate < $1.startDate }
        .map { ["titulo": $0.title ?? "Sin título", "inicio": f.string(from: $0.startDate), "todoElDia": $0.isAllDay] }
    print(String(data: try JSONSerialization.data(withJSONObject: lista), encoding: .utf8)!)
case "evento" where args.count == 4:
    pedirAcceso(.event)
    let evento = EKEvent(eventStore: store)
    evento.title = args[1]
    evento.startDate = fecha(args[2])
    evento.endDate = evento.startDate.addingTimeInterval(Double(Int(args[3]) ?? 60) * 60)
    evento.calendar = store.defaultCalendarForNewEvents
    try store.save(evento, span: .thisEvent)
case "recordatorio" where args.count >= 2:
    pedirAcceso(.reminder)
    let r = EKReminder(eventStore: store)
    r.title = args[1]
    r.calendar = store.defaultCalendarForNewReminders()
    if args.count == 3 {
        let d = fecha(args[2])
        r.dueDateComponents = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: d)
        r.addAlarm(EKAlarm(absoluteDate: d))
    }
    try store.save(r, commit: true)
case "permisos":
    pedirAcceso(.event)
    pedirAcceso(.reminder)
    print("Permisos concedidos")
default:
    salir("Uso: ray-mac permisos | agenda desde hasta | evento titulo inicio minutos | recordatorio titulo [fecha]")
}
