import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Networking
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model

// The sessions panel, and the owner of all data: calendars, cache, refresh.
// BarWidget.qml loads this once and reads `label` / `labelLines` for the bar.
Panel {
  id: root
  moduleName: "io.github.grantcharge.motorsport"
  manageIpc: false

  property var anchorItem: null

  // The bar tracks the widget mounted in its slot (BarWidget.qml), not this
  // nested panel, so popout identity and panel switching go through it.
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root

  readonly property var m: Model.Motorsport
  readonly property color fg: root.bar && root.bar.foreground !== undefined ? root.bar.foreground : Commons.Color.foreground
  readonly property string fontFamily: root.bar && root.bar.fontFamily ? root.bar.fontFamily : Style.font.family

  function open() {
    root.now = Date.now()
    root.controller.show()
    root.refresh(false)
  }

  function close() {
    root.controller.hide()
  }

  function toggle() {
    if (root.opened) root.close()
    else root.open()
  }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function")
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    return false
  }

  // ---- Settings (inline on the widget's shell.json entry).
  readonly property var series: m.enabledSeries(root.settings)
  readonly property bool showCountdown: setting("showCountdown", true) !== false
  readonly property bool showSeriesLabel: setting("showSeriesLabel", true) !== false
  readonly property bool raceOnly: setting("raceOnly", false) === true
  readonly property int panelRows: Math.max(3, Math.min(12, parseInt(setting("panelRows", 6), 10) || 6))
  readonly property bool h12: /a/i.test(Qt.locale().timeFormat(Locale.ShortFormat))

  onSeriesChanged: Qt.callLater(function() { root.refresh(false) })

  // ---- Data. `asset` is the bundled calendar; `cache` holds what the
  //      official sources last returned: { <series>: { saved, meetings } }.
  property var asset: null
  property var cache: ({})
  property bool cacheLoaded: false
  property bool assetLoaded: false
  readonly property bool ready: cacheLoaded && assetLoaded
  onReadyChanged: if (ready) refreshTimer.restart()
  property bool loading: false
  property real now: Date.now()

  readonly property var all: m.allMeetings(asset, cache, series)
  readonly property var barOptions: ({ showCountdown: showCountdown, showSeriesLabel: showSeriesLabel, raceOnly: raceOnly })
  readonly property string label: ready ? m.barText(all, series, now, barOptions) : ""
  readonly property var labelLines: ready ? m.barLines(all, series, now, barOptions) : []
  readonly property var sessionRows: m.rows(all, series, now, panelRows, raceOnly)

  readonly property real lastSaved: {
    var best = 0
    for (var i = 0; i < series.length; i++) {
      var rec = cache ? cache[series[i]] : null
      if (rec && rec.saved > best) best = rec.saved
    }
    return best
  }

  readonly property string zoneText: {
    var offset = -new Date(now).getTimezoneOffset()
    var sign = offset < 0 ? "-" : "+"
    var abs = Math.abs(offset)
    var minutes = abs % 60
    return "UTC" + sign + Math.floor(abs / 60) + (minutes ? ":" + (minutes < 10 ? "0" : "") + minutes : "")
  }

  readonly property string footerText: {
    var head = "times in " + zoneText
    if (loading) return head + "  ·  updating"
    if (lastSaved <= 0) return head + "  ·  offline, bundled calendar"
    return head + "  ·  updated " + m.whenLocal(lastSaved, h12, false)
  }

  readonly property string pluginDir: String(Qt.resolvedUrl(".")).replace(/^file:\/\//, "")
  readonly property string cacheDir: (Quickshell.env("XDG_CACHE_HOME") || (Quickshell.env("HOME") + "/.cache")) + "/omarchy-motorsport"

  property FileView assetFile: FileView {
    path: root.pluginDir + "calendar.json"
    printErrors: false
    onLoaded: {
      try { root.asset = JSON.parse(text()) } catch (e) { root.asset = null }
      root.assetLoaded = true
    }
    onLoadFailed: root.assetLoaded = true
  }

  property FileView cacheFile: FileView {
    path: root.cacheDir + "/cache.json"
    printErrors: false
    onLoaded: {
      try {
        var parsed = JSON.parse(text())
        if (parsed && typeof parsed === "object") root.cache = parsed
      } catch (e) {}
      root.cacheLoaded = true
    }
    onLoadFailed: root.cacheLoaded = true
  }

  // The cache folder has to exist before FileView can write into it.
  Process {
    id: cacheDirProc
    command: ["mkdir", "-p", root.cacheDir]
    running: true
  }

  Timer {
    id: saveTimer
    interval: 2000
    onTriggered: cacheFile.setText(JSON.stringify(root.cache))
  }

  function readCache(id, force) {
    var rec = root.cache ? root.cache[id] : null
    if (!rec) return null
    return { saved: force ? 0 : (rec.saved || 0), meetings: rec.meetings }
  }

  function writeCache(id, meetings) {
    var next = {}
    for (var key in root.cache) next[key] = root.cache[key]
    next[id] = { saved: Date.now(), meetings: meetings }
    root.cache = next
    saveTimer.restart()
  }

  // ---- Network. One curl at a time, read-only GETs to the official
  //      sources. A failure resolves to "" and the last good data stays.
  property var fetchQueue: []
  property var fetchJob: null

  function httpGet(url) {
    return new Promise(function(resolve) {
      root.fetchQueue.push({ url: url, resolve: resolve, text: "", streamDone: false, exited: false })
      root.pump()
    })
  }

  function pump() {
    if (root.fetchJob || root.fetchQueue.length === 0) return
    root.fetchJob = root.fetchQueue.shift()
    fetchProc.command = ["curl", "-fsSL", "--compressed", "--max-time", "15",
      "-A", "Mozilla/5.0 (X11; Linux x86_64) omarchy-motorsport", root.fetchJob.url]
    fetchWatchdog.restart()
    fetchProc.running = true
  }

  function settle(force) {
    var job = root.fetchJob
    if (!job) return
    if (!force && !(job.streamDone && job.exited)) return
    fetchWatchdog.stop()
    root.fetchJob = null
    job.resolve(job.text)
    Qt.callLater(root.pump)
  }

  Process {
    id: fetchProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        if (!root.fetchJob) return
        root.fetchJob.text = String(text || "")
        root.fetchJob.streamDone = true
        root.settle(false)
      }
    }
    onExited: function(exitCode) {
      if (!root.fetchJob) return
      if (exitCode !== 0) root.fetchJob.text = ""
      root.fetchJob.exited = true
      root.settle(false)
    }
  }

  // curl gives up after 15 s; this only fires if a process event went missing.
  Timer {
    id: fetchWatchdog
    interval: 25000
    onTriggered: {
      fetchProc.running = false
      root.settle(true)
    }
  }

  // Model.refreshIfStale decides what is due: every 6 hours, or every hour
  // when a session starts within 48 hours. It fetches only the chosen series.
  function refresh(force) {
    if (!root.ready || root.series.length === 0) return
    root.now = Date.now()
    root.loading = true
    m.refreshIfStale({
      now: root.now,
      series: root.series,
      asset: root.asset,
      read: function(id) { return root.readCache(id, force === true) },
      write: function(id, meetings) { root.writeCache(id, meetings) },
      get: function(url) { return root.httpGet(url) },
      onDone: function() { root.loading = false; root.now = Date.now() }
    }).then(function() { root.loading = false }, function() { root.loading = false })
  }

  // Refetch when the network comes back, so a slow Wi-Fi join at boot or
  // wake does not leave stale data until the next scheduled check.
  readonly property bool online: Networking.connectivity === NetworkConnectivity.Full
  onOnlineChanged: if (online && ready) refreshTimer.restart()

  Timer {
    id: refreshTimer
    interval: 15 * 60 * 1000
    repeat: true
    triggeredOnStart: true
    onTriggered: root.refresh(false)
  }

  // The countdown moves once a minute; twice a minute keeps it honest.
  Timer {
    interval: 30000
    running: true
    repeat: true
    onTriggered: root.now = Date.now()
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    centerOnBar: false
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(460))
    contentHeight: panel.fittedContentHeight(panel.loadedContentHeight)

    content: PanelKeyCatcher {
      id: keyCatcher
      implicitHeight: sessionColumn.implicitHeight
      anchors.fill: parent
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }

      Flickable {
        id: sessionScroll
        anchors.fill: parent
        contentWidth: width
        contentHeight: sessionColumn.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentHeight > height

        Column {
          id: sessionColumn
          width: sessionScroll.width
          spacing: Style.space(10)

          PanelSectionHeader {
            text: "Motorsport"
            foreground: root.fg
            fontFamily: root.fontFamily
          }

          Text {
            visible: root.sessionRows.length === 0
            width: parent.width
            wrapMode: Text.WordWrap
            textFormat: Text.PlainText
            text: root.series.length === 0
              ? "No series is on. Turn one on in the widget settings."
              : "No sessions to come."
            color: Qt.darker(root.fg, 1.5)
            font.family: root.fontFamily
            font.pixelSize: Style.font.bodySmall
            font.italic: true
          }

          Repeater {
            model: root.sessionRows

            Item {
              id: sessionRow
              required property var modelData
              width: sessionColumn.width
              height: Math.max(nameColumn.implicitHeight, timeColumn.implicitHeight)

              Text {
                id: seriesLabel
                anchors.left: parent.left
                anchors.top: parent.top
                width: Style.space(104)
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: sessionRow.modelData.label
                color: sessionRow.modelData.live ? Commons.Color.accent : Qt.darker(root.fg, 1.4)
                font.family: root.fontFamily
                font.pixelSize: Style.font.body
                font.bold: true
              }

              Column {
                id: nameColumn
                anchors.left: seriesLabel.right
                anchors.right: timeColumn.left
                anchors.rightMargin: Style.space(8)
                spacing: Style.space(2)

                Text {
                  width: parent.width
                  elide: Text.ElideRight
                  textFormat: Text.PlainText
                  text: sessionRow.modelData.event
                  color: root.fg
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.body
                }
                Text {
                  width: parent.width
                  elide: Text.ElideRight
                  textFormat: Text.PlainText
                  text: sessionRow.modelData.name
                  color: Qt.darker(root.fg, 1.5)
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                }
              }

              Column {
                id: timeColumn
                anchors.right: parent.right
                spacing: Style.space(2)

                Text {
                  anchors.right: parent.right
                  textFormat: Text.PlainText
                  text: root.m.whenLocal(sessionRow.modelData.start, root.h12, sessionRow.modelData.dateOnly)
                  color: root.fg
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.body
                }
                Text {
                  anchors.right: parent.right
                  textFormat: Text.PlainText
                  text: sessionRow.modelData.live ? "● live" : root.m.rowCountdown(sessionRow.modelData, root.now)
                  color: sessionRow.modelData.live ? Commons.Color.accent : Qt.darker(root.fg, 1.5)
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                }
              }
            }
          }

          PanelSeparator {
            foreground: root.fg
          }

          Text {
            width: parent.width
            elide: Text.ElideRight
            textFormat: Text.PlainText
            text: root.footerText
            color: Qt.darker(root.fg, 1.5)
            font.family: root.fontFamily
            font.pixelSize: Style.font.caption
          }
        }
      }
    }
  }
}
