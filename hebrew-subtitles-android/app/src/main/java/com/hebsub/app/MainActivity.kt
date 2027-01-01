package com.hebsub.app

import android.Manifest
import android.content.Intent
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.progressindicator.LinearProgressIndicator
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {
    private lateinit var player: ExoPlayer
    private lateinit var playerView: PlayerView
    private lateinit var subtitle: TextView
    private lateinit var status: TextView
    private var project: Project? = null

    private val picker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            getPreferences(MODE_PRIVATE).edit().putString("movie", uri.toString()).apply()
            open(uri)
            startTranslation()
        }
    }
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        playerView = findViewById(R.id.player)
        subtitle = findViewById(R.id.subtitle)
        status = findViewById(R.id.status)
        player = ExoPlayer.Builder(this).build()
        player.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                status.isVisible = true
                status.text = "הטלפון לא מצליח לנגן את הסרט הזה (${error.errorCodeName})."
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        })
        playerView.player = player
        // Keep the subtitle on the picture itself rather than in the black bars around it.
        val picture = playerView.findViewById<View>(androidx.media3.ui.R.id.exo_content_frame)
        picture.addOnLayoutChangeListener { _, _, _, _, bottom, _, _, _, _ ->
            subtitle.translationY = (bottom - playerView.height).toFloat()
        }

        findViewById<View>(R.id.pick).setOnClickListener { picker.launch(arrayOf("video/*")) }
        findViewById<View>(R.id.stop).setOnClickListener { WorkService.stop(this) }
        findViewById<View>(R.id.resume).setOnClickListener { startTranslation() }
        findViewById<View>(R.id.export).setOnClickListener {
            player.pause()
            project?.let { WorkService.export(this, it.uri) }
        }
        findViewById<View>(R.id.share).setOnClickListener { shareSrt() }

        getPreferences(MODE_PRIVATE).getString("movie", null)?.let {
            try { open(Uri.parse(it)) } catch (_: Exception) { project = null }
        }
        applyOrientation(resources.configuration)
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch { WorkService.state.collect { render(it) } }
                launch { while (true) { syncSubtitle(); delay(40) } }
            }
        }
    }

    private fun open(uri: Uri) {
        val p = Project(this, uri)
        project = p
        if (WorkService.state.value.phase == Phase.IDLE) {
            WorkService.state.value = WorkState(cues = p.cues(), doneMs = p.doneMs())
        }
        player.setMediaItem(MediaItem.fromUri(uri))
        player.prepare()
        playerView.isVisible = true
        findViewById<View>(R.id.hint).isVisible = false
        render(WorkService.state.value)
    }

    private fun startTranslation() {
        val uri = project?.uri ?: return
        if (Build.VERSION.SDK_INT >= 33) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        if (Models.ready(WorkService.modelDir(this))) { WorkService.translate(this, uri); return }
        val metered = getSystemService(ConnectivityManager::class.java).isActiveNetworkMetered
        MaterialAlertDialogBuilder(this)
            .setTitle("הורדה חד-פעמית")
            .setMessage(
                "כדי לתרגם בתוך הטלפון, בלי לשלוח את הסרט לשום מקום, צריך להוריד פעם אחת מודל בגודל " +
                    "%.1f GB.".format(Models.totalBytes / 1e9) +
                    if (metered) "\n\nאתם לא מחוברים ל-Wi-Fi. ההורדה תנצל את חבילת הגלישה." else "",
            )
            .setPositiveButton("הורדה") { _, _ -> WorkService.translate(this, uri) }
            .setNegativeButton("לא עכשיו", null)
            .show()
    }

    private fun render(s: WorkState) {
        val busy = s.phase != Phase.IDLE
        val has = project != null
        val done = s.doneMs == Project.DONE
        status.text = if (busy) WorkService.label(s.phase, s.fraction) else s.message
        status.isVisible = !status.text.isNullOrEmpty()
        findViewById<LinearProgressIndicator>(R.id.progress).apply {
            isVisible = busy
            if (busy) setProgressCompat((s.fraction * 1000).toInt(), false)
        }
        findViewById<View>(R.id.pick).isVisible = !busy
        findViewById<View>(R.id.stop).isVisible = busy
        findViewById<TextView>(R.id.resume).apply {
            isVisible = !busy && has && !done
            text = if (s.doneMs > 0) "המשך תרגום" else "תרגום הסרט"
        }
        findViewById<View>(R.id.export).isVisible = !busy && done && s.cues.isNotEmpty()
        findViewById<View>(R.id.share).isVisible = !busy && s.cues.isNotEmpty()
    }

    private fun syncSubtitle() {
        val s = WorkService.state.value
        val pos = player.currentPosition
        val cue = Cues.at(s.cues, pos)
        val text = when {
            cue != null -> cue.text
            s.phase == Phase.TRANSLATING && player.isPlaying && pos > s.doneMs -> "Translating…"
            else -> ""
        }
        if (subtitle.text.toString() != text) subtitle.text = text
        subtitle.isVisible = text.isNotEmpty() && project != null
    }

    private fun shareSrt() {
        val file = project?.srt ?: return
        val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
        val send = Intent(Intent.ACTION_SEND).setType("application/x-subrip")
            .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        startActivity(Intent.createChooser(send, null))
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyOrientation(newConfig)
    }

    /** Landscape is for watching: only the movie and its subtitles stay on screen. */
    private fun applyOrientation(c: Configuration) {
        val wide = c.orientation == Configuration.ORIENTATION_LANDSCAPE && project != null
        findViewById<View>(R.id.controls).isVisible = !wide
        subtitle.textSize = if (wide) 20f else 15f
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        if (wide) bars.hide(WindowInsetsCompat.Type.systemBars()) else bars.show(WindowInsetsCompat.Type.systemBars())
    }

    override fun onStop() {
        player.pause()
        super.onStop()
    }

    override fun onDestroy() {
        player.release()
        super.onDestroy()
    }
}
