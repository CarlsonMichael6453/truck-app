// .NET Framework 4.8, x64. No system installs and no permissions beyond this user.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Switchyard Truck Club")]
[assembly: AssemblyDescription("Switchyard Truck Club local Windows player")]
[assembly: AssemblyProduct("Switchyard Truck Club")]
[assembly: AssemblyCompany("KoiFlame Studios LLC")]
[assembly: AssemblyVersion("0.9.0.0")]
[assembly: AssemblyFileVersion("0.9.0.0")]

namespace Switchyard {
  internal sealed class Player : Form {
    private readonly WebView2 view = new WebView2();
    private readonly Label message = new Label();
    private readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    private readonly string profile, report;
    private readonly bool smoke, reload, isolated, pair;
    private WebView2 verifyTarget;
    private Process server;
    private string origin;
    private bool closing, started, full;
    private FormWindowState oldState;
    private Rectangle oldBounds;
    private readonly Timer watchdog = new Timer();

    [STAThread]
    static int Main(string[] args) {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      using (var p = new Player(args)) {
        Application.Run(p);
        p.StopServer();
      }
      return Environment.ExitCode;
    }
    private Player(string[] args) {
      reload = Array.IndexOf(args, "--verify-reload") >= 0;
      pair = !reload && Array.IndexOf(args, "--verify-pair") >= 0;
      smoke = pair || reload || Array.IndexOf(args, "--verify") >= 0;
      isolated = smoke && Array.IndexOf(args, "--isolated") >= 0;
      Text = "Switchyard   /   Truck Club";
      BackColor = Color.FromArgb(16,23,29);
      Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
      StartPosition = FormStartPosition.CenterScreen;
      AutoScaleMode = AutoScaleMode.Dpi;
      MinimumSize = new Size(700, 460);
      ClientSize = new Size(1344, 812);
      if (smoke) {
        // Verification uses a separate profile and a fixed set of player actions.
        // Never access the player's normal cache, downloads or garage.
        string output = Environment.GetEnvironmentVariable("SY_OUTPUT");
        if (String.IsNullOrWhiteSpace(output)) output = Path.GetTempPath();
        report = Path.Combine(Path.GetFullPath(output), "native-verification");
        Directory.CreateDirectory(report);
        profile = Path.Combine(report,"test-profile");
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Location = new Point(SystemInformation.VirtualScreen.Left-4500,SystemInformation.VirtualScreen.Top-3600);
        ClientSize = new Size(1280,800);
        Environment.ExitCode = 2;
        watchdog.Interval = pair ? 90000 : 60000;
        watchdog.Tick += delegate { Log("FAIL timeout"); Close(); };
        watchdog.Start();
      } else {
        profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
          "KoiFlame", "Switchyard Candidate", "WebView");
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(Width,area.Width),Math.Min(Height,area.Height));
      }
      message.BackColor = BackColor;
      message.ForeColor = Color.FromArgb(255,224,192);
      message.Font = new Font("Segoe UI",16f,FontStyle.Bold);
      message.TextAlign = ContentAlignment.MiddleCenter;
      message.Dock = DockStyle.Fill;
      message.Text = "SWITCHYARD\r\n\r\nOpening the garage...";
      view.DefaultBackgroundColor = BackColor;
      view.Dock = DockStyle.Fill;
      Controls.Add(view); Controls.Add(message);
      message.BringToFront();
      Shown += async delegate { await Launch(); };
      FormClosing += BeforeClose;
      FormClosed += delegate { StopServer(); };
    }
    protected override bool ShowWithoutActivation { get { return smoke; } }
    private void Log(string value) {
      if (!smoke) return;
      File.AppendAllText(Path.Combine(report, "verify.log"), value + "\r\n", new UTF8Encoding(false));
    }
    private void Failed(string hint, Exception e) {
      Environment.ExitCode = 1;
      if (smoke) {
        Log("FAIL " + hint + " " + (e == null ? "" : e.GetType().Name + " " + e.Message));
        Close();
      } else {
        message.Text = "SWITCHYARD\r\n\r\n" + hint;
        message.Visible = true;
        message.BringToFront();
      }
    }
    private async Task StartAuthority() {
      var info = new ProcessStartInfo();
      info.FileName = Path.Combine(root,"runtime","node.exe");
      info.WorkingDirectory = Path.Combine(root,"game");
      info.Arguments = "server/start.mjs --player" + (isolated ? " --isolated" : "");
      info.CreateNoWindow = true;
      info.WindowStyle = ProcessWindowStyle.Hidden;
      info.UseShellExecute = false;
      info.RedirectStandardInput = true;
      info.RedirectStandardOutput = true;
      info.RedirectStandardError = true;
      info.EnvironmentVariables.Remove("NODE_OPTIONS");
      info.EnvironmentVariables.Remove("NODE_PATH");
      info.EnvironmentVariables.Remove("SWITCHYARD_ORIGIN");
      server = new Process();
      server.StartInfo = info;
      server.Start();
      server.BeginErrorReadLine();
      var read = server.StandardOutput.ReadLineAsync();
      if (await Task.WhenAny(read,Task.Delay(11000)) != read) throw new TimeoutException("Local authority");
      var line = await read;
      const string prefix = "SWITCHYARD_READY ";
      Uri uri;
      if (String.IsNullOrEmpty(line) || !line.StartsWith(prefix,StringComparison.Ordinal) ||
          !Uri.TryCreate(line.Substring(prefix.Length),UriKind.Absolute,out uri) ||
          uri.Scheme!="http" || uri.Host!="127.0.0.1" || !String.IsNullOrEmpty(uri.UserInfo) ||
          (!isolated && uri.Port!=47321) || uri.Port<1024 || uri.AbsolutePath!="/") {
        throw new InvalidOperationException("Authority could not bind to the local port.");
      }
      origin = uri.GetLeftPart(UriPartial.Authority);
      Log("Authority confirmed on loopback. Child PID " + server.Id);
      server.EnableRaisingEvents = true;
      server.Exited += delegate {
        if (closing || IsDisposed || !IsHandleCreated) return;
        try { BeginInvoke(new Action(delegate {
          if (!closing) Failed("The local game server stopped. Close this window and restart Switchyard.",null);
        })); } catch(InvalidOperationException) {}
      };
    }
    private void StopServer() {
      closing = true;
      if (server == null) return;
      try {
        if (!server.HasExited) {
          try { server.StandardInput.WriteLine("quit"); server.StandardInput.Close(); } catch(IOException) {}
          if (!server.WaitForExit(4500)) { server.Kill(); server.WaitForExit(1500); }
        }
        Log("Authority stopped. Exit " + server.ExitCode);
      } catch(InvalidOperationException) {}
      finally { server.Dispose();server=null; }
    }
    private async void BeforeClose(object sender,FormClosingEventArgs e) {
      if (closing) return;
      closing=true;
      watchdog.Stop();
      if (started && view.CoreWebView2!=null && e.CloseReason==CloseReason.UserClosing) {
        e.Cancel=true;
        try {
          var lastSave = view.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('pagehide'))");
          await Task.WhenAny(lastSave,Task.Delay(650));
        } catch(Exception) {}
        if (!IsDisposed && IsHandleCreated) BeginInvoke(new Action(Close));
      }
    }
    private bool SamePage(string url) {
      Uri uri;
      return Uri.TryCreate(url,UriKind.Absolute,out uri) &&
             uri.GetLeftPart(UriPartial.Authority)==origin && String.IsNullOrEmpty(uri.UserInfo) &&
             (uri.AbsolutePath=="/"||uri.AbsolutePath=="/index.html");
    }
    private void WindowMode(bool enable) {
      if(full==enable||smoke)return;
      full=enable;
      if (enable) {
        oldState=WindowState;
        oldBounds=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
        WindowState=FormWindowState.Normal;
        FormBorderStyle=FormBorderStyle.None;
        Bounds=Screen.FromControl(this).Bounds;
      } else {
        FormBorderStyle=FormBorderStyle.Sizable;
        Bounds=oldBounds;
        WindowState=oldState;
      }
    }
    private void FileDownload(object sender,CoreWebView2DownloadStartingEventArgs e) {
      var ext = Path.GetExtension(e.ResultFilePath).ToLowerInvariant();
      if(smoke || !SamePage(view.Source.AbsoluteUri) ||
         !e.DownloadOperation.Uri.StartsWith("blob:"+origin+"/",StringComparison.Ordinal) ||
         (ext!=".json" && ext!=".png" && ext!=".glb")) { e.Cancel=true;return; }
      var deferral=e.GetDeferral();
      e.Handled=true;
      BeginInvoke(new Action(delegate {
        try {
          using (var choose=new SaveFileDialog()) {
            choose.Title=ext==".png"?"Save truck photo":ext==".glb"?"Export editable 3D model":"Export truck build";
            choose.OverwritePrompt=true;
            choose.DefaultExt=ext.Substring(1);
            choose.FileName=Path.GetFileName(e.ResultFilePath);
            choose.Filter=ext==".png"?"PNG image (*.png)|*.png":ext==".glb"?"3D model (*.glb)|*.glb":"Truck build (*.json)|*.json";
            if (choose.ShowDialog(this)==DialogResult.OK && String.Equals(Path.GetExtension(choose.FileName),ext,StringComparison.OrdinalIgnoreCase))
              e.ResultFilePath=choose.FileName;
            else e.Cancel=true;
          }
        } catch(Exception) { e.Cancel=true; }
        finally { deferral.Complete(); }
      }));
    }
    private void Guard(CoreWebView2 core) {
      var settings=core.Settings;
      settings.AreDevToolsEnabled=false;
      settings.AreHostObjectsAllowed=false;
      settings.AreDefaultContextMenusEnabled=false;
      settings.IsStatusBarEnabled=false;
      settings.IsWebMessageEnabled=false;
      settings.IsGeneralAutofillEnabled=false;
      settings.IsPasswordAutosaveEnabled=false;
      settings.IsBuiltInErrorPageEnabled=false;
      settings.IsSwipeNavigationEnabled=false;
      core.NavigationStarting += delegate(object sender,CoreWebView2NavigationStartingEventArgs e) { e.Cancel=!SamePage(e.Uri); };
      core.FrameNavigationStarting += delegate(object sender,CoreWebView2NavigationStartingEventArgs e) { e.Cancel=true; };
      core.NewWindowRequested += delegate(object sender,CoreWebView2NewWindowRequestedEventArgs e) { e.Handled=true; };
      core.PermissionRequested += delegate(object sender,CoreWebView2PermissionRequestedEventArgs e) { e.State=CoreWebView2PermissionState.Deny; };
      core.DownloadStarting += FileDownload;
      core.ContainsFullScreenElementChanged += delegate { WindowMode(core.ContainsFullScreenElement); };
      core.ProcessFailed += delegate(object sender,CoreWebView2ProcessFailedEventArgs e) {
        if (!closing && (e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                         e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited))
           Failed("The graphics view closed. Restart Switchyard.",null);
      };
    }
    private async Task Launch() {
      Log("Starting packaged Switchyard " + (reload?"reload":"play")+" check.");
      try { await StartAuthority(); }
      catch(Exception ex) {
        Failed("Cannot start the local game. Extract the full folder and close other Switchyard windows.\r\nThe player needs local port 47321.",ex);
        StopServer();return;
      }
      if(closing)return;
      try {
        var env=await CoreWebView2Environment.CreateAsync(null,profile);
        if(closing)return;
        await view.EnsureCoreWebView2Async(env);
        if(closing)return;
        var core=view.CoreWebView2;
        Log("WebView2 " + core.Environment.BrowserVersionString);
        Guard(core);
        core.NavigationCompleted += async delegate(object sender,CoreWebView2NavigationCompletedEventArgs e) {
          if (closing)return;
          if (!e.IsSuccess) { Failed("The local game did not load. Extract the complete Windows folder and try again.",null);return; }
          if(!SamePage(view.Source.AbsoluteUri))return;
          message.Visible=false;
          if(!smoke)view.Focus();
          if(!started){
            started=true;
            if(smoke) {
              try{await Verify();}
              catch(Exception ex){Failed("Game check failed.",ex);}
            }
          }
        };
        core.Navigate(origin+"/");
      } catch(Exception ex) {
        Failed("Cannot open the 3D player. Check Microsoft Edge WebView2 Runtime and extract the complete package.",ex);
        StopServer();
      }
    }
    // This fixed smoke path invokes the shipped UI. No bridge, debug port, or
    // caller-supplied script is exposed to web pages or other processes.
    private Task<string> Eval(string expression) { return (verifyTarget ?? view).CoreWebView2.ExecuteScriptAsync(expression); }
    private async Task Must(string expr,string name) {
      for(int i=0;i<120;i++){
        if(closing)throw new InvalidOperationException("Interrupted");
        if(await Eval("Boolean("+expr+")")=="true"){Log("PASS "+name);return;}
        await Task.Delay(100);
      }
      var status=await Eval("document.getElementById('loadingText')?.innerText");
      throw new InvalidOperationException(name+" timed out. "+status);
    }
    private async Task PressButton(string selector) {
      var ok=await Eval("(()=>{const b=document.querySelector(\""+selector+"\");if(!b||!b.offsetWidth||b.disabled)return false;b.click();return true})()");
      if(ok!="true")throw new InvalidOperationException("Missing button "+selector);
      await Task.Delay(170);
    }
    private async Task Snapshot(string name) {
      await Task.Delay(600);
      using(var output=File.Create(Path.Combine(report,name+".png"))) {
        await (verifyTarget ?? view).CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
        if(output.Length<24000)throw new InvalidOperationException("Blank capture");
      }
      Log("Captured "+name);
    }
    // Optional two-profile package test. Both views load the real bundled
    // server and player. No ticket, link, code, or private key is logged.
    private async Task CheckPair() {
      await PressButton("#sheet [data-act='reveal']");
      string code=(await Eval("document.querySelector('.invite-code code').innerText.replace(/-/g,'')")).Trim('"');
      await PressButton("#sheet [data-act='reveal']");
      if(!System.Text.RegularExpressions.Regex.IsMatch(code,"^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$"))
        throw new InvalidOperationException("Unexpected local invite format.");
      using(var guest=new WebView2()){
        guest.SetBounds(0,0,393,Math.Min(800,ClientSize.Height));
        guest.DefaultBackgroundColor=BackColor;Controls.Add(guest);
        guest.BringToFront();
        try {
          var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(report,"guest-profile"));
          await guest.EnsureCoreWebView2Async(env);
          Guard(guest.CoreWebView2);
          guest.CoreWebView2.Navigate(origin+"/#join="+code);
          verifyTarget=guest;
          await Must("document.querySelector('#game[data-ready=true]') && document.querySelector('#joinCode')?.value.length===14 && !location.hash","second profile received invite");
          verifyTarget=null;
          await Must("document.querySelector('#game')?.dataset.crew==='1'","invite alone did not admit a guest");
          verifyTarget=guest;
          await PressButton("#sheet [data-act='join']");
          await Must("document.querySelector('#game[data-connection=live]')?.dataset.replicas==='1' && !document.querySelector('.invite-code')","guest joined, sees host, cannot manage invitations");
          await PressButton("#sheet [data-act='dismiss']");
          await PressButton("[data-act='fleet']");
          await PressButton("#sheet [data-act='select:12']");
          await PressButton("[data-act='part:paint:#337fab']");
          await Snapshot("native-guest");
          verifyTarget=null;
          await Must("document.querySelector('#game')?.dataset.replicas==='1' && document.querySelector('#sheetBody').innerText.includes('Sundial') && Array.from(document.querySelectorAll('#sheetBody .member .paintChip')).some(el=>el.style.getPropertyValue('--color').trim()==='#337fab')","host sees guest truck and fresh paint");
          await PressButton("#sheet [data-act='lineup']");
          await Must("document.querySelector('#game[data-mode=photo]') && document.querySelector('#cameraUI [data-act=capture]')","shared lineup opened");
          await Snapshot("native-pair");
          await PressButton("#cameraUI [data-act='photo']");
          verifyTarget=guest;
          await PressButton("#nav [data-act='crew']");
          await PressButton("#sheet [data-act='leave']");
          await Must("document.querySelector('#game[data-connection=solo]')","guest exited");
          verifyTarget=null;
          await Must("document.querySelector('#game[data-connection=live]')?.dataset.crew==='1' && document.querySelector('#game')?.dataset.replicas==='0'","host session continued after guest left");
          await PressButton("#nav [data-act='crew']");
        } finally {
          verifyTarget=null;Controls.Remove(guest);
        }
      }
    }
    private async Task Verify() {
      await Must("document.querySelector('#game[data-ready=true]') && document.querySelector('#view').width>300","ready garage");
      if(reload) {
        await Must("document.querySelector('#hex-paint').value.toLowerCase()==='#159f98'","previous drive's paint persisted on restart");
        await PressButton("[data-act='tab:7']");
        await Must("document.querySelector('#choices').innerText.includes('Native Test')","named build restored");
        await Snapshot("native-restored");
        await PressButton("#choices [data-act='build-card']");
        await Must("document.querySelector('#sheet[open] .shot')?.naturalWidth===1080","importable build card preview");
        await Snapshot("native-card");
        await PressButton("#sheet [data-act='dismiss']");
      } else {
        await Snapshot("native-garage");
        await PressButton("[data-act='part:paint:#159f98']");
        await PressButton("[data-act='tab:2']");
        await PressButton("[data-act='part:wheel:4']");
        await Must("document.querySelector(`[data-act='part:wheel:4']`).getAttribute('aria-pressed')==='true'","wheel choice");
        await PressButton("[data-act='quick-save']");
        await Eval("document.getElementById('presetNameDialog').value='Native Test'");
        await PressButton("[data-act='save-confirm']");
        await PressButton("#nav [data-act='drive']");
        await Must("document.querySelector('#game[data-mode=drive]') && document.getElementById('speed')","cruise loaded");
        await Eval("document.getElementById('view').dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',bubbles:true}))");
        await Must("Number(document.getElementById('speed').textContent)>14","keyboard acceleration");
        await Eval("document.getElementById('view').dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW',bubbles:true}))");
        await Snapshot("native-drive");
        await PressButton("#roadUI [data-act='photo']");
        await PressButton("#cameraUI [data-act='capture']");
        await Must("document.querySelector('.shot')?.naturalWidth>300","photo preview");
        await PressButton("#sheet [data-act='dismiss']");
        await PressButton("#cameraUI [data-act='photo']");
        await PressButton("#roadUI [data-act='garage']");
        await PressButton("#nav [data-act='crew']");
        await PressButton("#sheet [data-act='host']");
        await Must("document.querySelector('#game[data-connection=live]') && document.querySelector('.invite-code')","signed private meet");
        if(pair) await CheckPair();
        await PressButton("#sheet [data-act='leave']");
        await Must("document.querySelector('#game[data-connection=solo]')","leave meet");
      }
      Log("PASS packaged player "+(reload?"restore":"smoke"));
      Environment.ExitCode=0;
      BeginInvoke(new Action(Close));
    }
  }
}
