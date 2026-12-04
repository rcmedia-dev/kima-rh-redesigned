package com.kima.rh.colaborador

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import com.onesignal.OneSignal

/**
 * Ponte entre a UI React e o SDK nativo da OneSignal.
 *
 * O `external_id` da subscrição é o ID de utilizador do Appwrite, o mesmo que
 * o desktop guarda em `employees.accountUserId`. Assim a função `push-notify`
 * consegue enviar um push apenas para o colaborador visado.
 */
@InvokeArg
class LoginArgs {
  lateinit var userId: String
}

@TauriPlugin
class OneSignalPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun login(invoke: Invoke) {
    val args = invoke.parseArgs(LoginArgs::class.java)

    // Sem App ID configurado o SDK não arranca; a app segue sem push.
    if (!OneSignal.isInitialized) {
      invoke.resolve()
      return
    }

    OneSignal.login(args.userId)
    invoke.resolve()
  }

  @Command
  fun logout(invoke: Invoke) {
    if (OneSignal.isInitialized) {
      OneSignal.logout()
    }
    invoke.resolve()
  }
}
