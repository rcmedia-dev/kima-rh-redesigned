package com.kima.rh.colaborador

import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import com.onesignal.OneSignal
import com.onesignal.debug.LogLevel
import kotlinx.coroutines.launch

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val brand = Color.parseColor("#6750A4")
    window.statusBarColor = brand
    window.navigationBarColor = brand

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isStatusBarContrastEnforced = false
      window.isNavigationBarContrastEnforced = false
    }

    WindowInsetsControllerCompat(window, window.decorView).apply {
      isAppearanceLightStatusBars = false
      isAppearanceLightNavigationBars = false
    }

    initPushNotifications()
  }

  /**
   * OneSignal entrega os pushes mesmo com a app fechada; tocar na notificação
   * abre esta atividade. O ID da aplicação vem do Gradle (`onesignalAppId`),
   * para não ser preciso mexer no código ao trocar de projeto.
   */
  private fun initPushNotifications() {
    val appId = BuildConfig.ONESIGNAL_APP_ID
    if (appId.isBlank()) {
      Log.w("KimaPush", "OneSignal sem app id: defina onesignalAppId em gradle.properties.")
      return
    }

    OneSignal.initWithContext(applicationContext, appId)

    if (BuildConfig.DEBUG) {
      OneSignal.Debug.logLevel = LogLevel.VERBOSE
    }

    // Android 13+ pede a permissão de notificações ao utilizador.
    lifecycleScope.launch {
      OneSignal.Notifications.requestPermission(true)
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    // O design system define os tamanhos; não deixar a fonte do sistema inflacionar o layout.
    webView.settings.textZoom = 100
  }
}
