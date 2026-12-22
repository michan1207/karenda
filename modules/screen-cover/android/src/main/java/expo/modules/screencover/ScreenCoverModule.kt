package expo.modules.screencover

import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** アプリの切り替え画面に中身を出さない。許可も通信も使わない */
class ScreenCoverModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ScreenCover")

    AsyncFunction<Unit, Boolean>("setCovered") { covered: Boolean ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        activity.setRecentsScreenshotEnabled(!covered)
      } else if (covered) {
        // Android 12 以前は切り替え画面だけを隠せないので、スクリーンショットも撮れなくなる
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }.runOnQueue(Queues.MAIN)
  }
}
