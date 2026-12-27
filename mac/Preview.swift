import AppKit
import WebKit

// Verification runs in a non-persistent web data store. The interactive app uses
// its own bundle identity and never opens a production profile or local service.
@MainActor
final class Preview: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    let checking = CommandLine.arguments.contains("--verify")
    var window: NSWindow!
    var web: WKWebView!
    var started = Date()
    var loaded = false
    var failed = false
    var file: URL!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let app = NSApplication.shared
        let menu = NSMenu()
        let main = menu.addItem(withTitle: "Preview", action: nil, keyEquivalent: "")
        let actions = NSMenu()
        actions.addItem(withTitle: "Quit Da Environment Preview", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        main.submenu = actions
        let edit = menu.addItem(withTitle: "Edit", action: nil, keyEquivalent: "")
        let edits = NSMenu()
        for (name,key) in [("Undo","z"),("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")] {
            let method = name == "Select All" ? "selectAll:" : name.lowercased()+":"
            edits.addItem(withTitle: name, action: Selector(method), keyEquivalent: key)
        }
        edit.submenu = edits
        app.mainMenu = menu
        file = Bundle.main.resourceURL!.appendingPathComponent("Workspace/index.html")
        guard FileManager.default.fileExists(atPath:file.path) else { return problem("Extract the complete workspace and rebuild the preview.") }
        let config = WKWebViewConfiguration()
        if checking { config.websiteDataStore = .nonPersistent() }
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        let rect = NSRect(x: 0,y: 0,width: 1440,height: 900)
        window = NSWindow(contentRect:rect,styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.title = "Da Environment Preview"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.contentMinSize = NSSize(width:920,height:630)
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        if !checking {window.makeKeyAndOrderFront(nil); app.activate(ignoringOtherApps:true)}
        web.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
        DispatchQueue.main.asyncAfter(deadline: .now()+20) { [weak self] in
            guard let self else {return}
            if !self.loaded || self.checking {self.problem("The workspace could not finish its local startup check.")}
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool{true}
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let target = action.targetFrame, let url = action.request.url else { decisionHandler(.cancel); return }
        let allowed = target.isMainFrame ? (url.isFileURL && url.standardizedFileURL.path == file.standardizedFileURL.path) :
            (url.absoluteString == "about:srcdoc" || url.absoluteString == "about:blank" || url.scheme == "blob")
        decisionHandler(allowed ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){problem(error.localizedDescription)}
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {problem("The local view stopped. Reopen the preview to recover saved files.")}
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        webView.evaluateJavaScript("Boolean(document.querySelector('[data-view=desk]'))"){ value, error in
            guard value as? Bool == true else {return self.problem("Local storage or the workspace files are unavailable.")}
            self.loaded=true
            if self.checking { self.verify() }
        }
    }
    func verify(){
        let startup = Int(Date().timeIntervalSince(started)*1000)
        let script = """
        const select=s=>document.querySelector(s);
        const use=s=>select(s).click();
        use('[data-open=office]'); use('[data-open=agent]');
        const draft=select('textarea');draft.value='Local check';draft.dispatchEvent(new Event('input'));
        use('[data-open=desk]');use('[data-open=agent]');
        if (select('textarea').value!=='Local check'||document.querySelectorAll('[role=tab]').length!==3)throw Error('Switch failed');
        use('.tabClose');use('[data-open=office]');use('.tabClose');
        use('[data-task=samples]');use('[data-example=dasheets]');
        for(let i=0;i<100;i++){
          if(select('iframe')?.contentDocument?.querySelector('#app > *'))return 'three tabs, retained draft and spreadsheet';
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        throw Error('Missing sheet');
        """
        web.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page){result in
            switch result{
            case .success(let value):print("PASS · \(value) · \(startup) ms from application launch callback to Desk DOM");exit(0)
            case .failure(let error): self.problem(error.localizedDescription)
            }
        }
    }
    func problem(_ text:String){
        if failed {return}
        failed=true
        if checking {print("FAIL · "+text);exit(1)}
        let alert=NSAlert();alert.messageText="Da Environment Preview";alert.informativeText=text
        alert.runModal();NSApp.terminate(nil)
    }
}
@main struct Launch {
@MainActor static func main() {
let app = NSApplication.shared
let delegate = Preview()
app.setActivationPolicy(delegate.checking ? .accessory : .regular)
app.delegate = delegate
withExtendedLifetime(delegate) { app.run() }
}
}
