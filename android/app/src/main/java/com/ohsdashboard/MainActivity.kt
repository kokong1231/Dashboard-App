package com.ohsdashboard

import android.content.pm.ActivityInfo
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun getMainComponentName(): String = "OhsDashboard"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  // 폰(짧은 변 600dp 미만)은 펫 채팅 화면 — 세로 고정, 시스템 바 표시, 화면 꺼짐 허용.
  // 태블릿은 기존 대시보드 — 가로, 몰입 모드, 화면 켜둠. (JS 의 utils/device.ts 와 같은 기준)
  private val isPhone: Boolean
    get() = resources.configuration.smallestScreenWidthDp < 600

  override fun onCreate(savedInstanceState: Bundle?) {
    requestedOrientation =
        if (isPhone) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        else ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    super.onCreate(savedInstanceState)
    if (isPhone) return
    // Keep screen on while the app is in the foreground
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    // Start in immersive fullscreen (hides both status bar and nav bar)
    applyImmersiveMode()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && !isPhone) {
      applyImmersiveMode()
    }
  }

  private fun applyImmersiveMode() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      // Android 11+ (API 30+): use WindowInsetsController
      window.setDecorFitsSystemWindows(false)
      val controller = window.insetsController
      if (controller != null) {
        controller.hide(
          android.view.WindowInsets.Type.statusBars() or
          android.view.WindowInsets.Type.navigationBars()
        )
        controller.systemBarsBehavior =
          android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      }
    } else {
      // Android 10 and below: use legacy flags
      @Suppress("DEPRECATION")
      window.decorView.systemUiVisibility = (
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_FULLSCREEN
      )
    }
  }
}
