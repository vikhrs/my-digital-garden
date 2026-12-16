package com.arevchat.app

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/** Full-screen call layout, separate from the Android-controlled heads-up banner. */
internal class IncomingCallScreen(private val activity: Activity) {
    private fun px(v: Int) = (v*activity.resources.displayMetrics.density + .5f).toInt()
    private fun color(s: String) = Color.parseColor(s)
    private fun round(c: Int, radius: Int) = GradientDrawable().apply {
        setColor(c);cornerRadius=px(radius).toFloat()
    }
    private fun gradient(a: String,b: String,corner: Int = 0) =
        GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(color(a),color(b))).apply {
            cornerRadius=px(corner).toFloat()
        }
    private fun label(words: String,sp: Float,tint: String,bold: Boolean=false) =
        TextView(activity).apply {
            text=words;textSize=sp;setTextColor(color(tint));gravity=Gravity.CENTER
            if(bold)typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
        }
    private fun gap(height: Int) = View(activity).apply {
        layoutParams=LinearLayout.LayoutParams(1,px(height))
        importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private fun action(text: String,accept: Boolean,click: ()->Unit) =
        LinearLayout(activity).apply {
            orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
            contentDescription=text;isClickable=true;isFocusable=true
            setOnClickListener { click() }
            val button=ImageView(activity).apply {
                setImageResource(if(accept) R.drawable.ic_arev_answer else R.drawable.ic_arev_decline)
                setPadding(px(19),px(19),px(19),px(19))
                background=RippleDrawable(ColorStateList.valueOf(0x55ffffff),if(accept)
                    gradient("#28D48E","#0CA766",36) else gradient("#FF6A74","#DC3651",36),round(Color.WHITE,36))
                importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            addView(button,LinearLayout.LayoutParams(px(70),px(70)))
            addView(gap(10))
            addView(label(text,14f,"#E7EDFC",true).apply { importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO })
        }

    fun view(call: JSONObject,accept: ()->Unit,decline: ()->Unit): View {
        activity.window.statusBarColor=color("#1B2444")
        activity.window.navigationBarColor=color("#101624")
        val name=PushState.name(call.optString("nick"))
        val initials=name.split(Regex("\\s+")).filter { it.isNotBlank() }.take(2)
            .map { it.first().uppercaseChar() }.joinToString("").ifBlank { "A" }
        val root=LinearLayout(activity).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER_HORIZONTAL
            background=gradient("#1B2444","#101624")
            setPadding(px(20),px(18),px(20),px(26))
        }
        val brand=LinearLayout(activity).apply {
            orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER
            background=round(0x227e9eff,24)
            setPadding(px(10),px(5),px(16),px(5))
            addView(ImageView(activity).apply { setImageResource(R.mipmap.ic_launcher) },LinearLayout.LayoutParams(px(27),px(27)))
            addView(label("ArevChat",14f,"#DCE7FF",true).apply { setPadding(px(7),0,0,0) })
        }
        root.addView(brand)
        val middle=LinearLayout(activity).apply { orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER }
        val avatarSize=if(activity.resources.configuration.screenHeightDp<540) 72 else 106
        val avatar=label(initials,if(avatarSize<100) 29f else 42f,"#FFFFFF",true).apply {
            background=gradient("#4F89FB","#8959EB",avatarSize/2)
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        middle.addView(avatar,LinearLayout.LayoutParams(px(avatarSize),px(avatarSize)))
        middle.addView(gap(14))
        middle.addView(label(name,29f,"#F5F7FF",true).apply {
            maxLines=2;ellipsize=TextUtils.TruncateAt.END
        },LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT))
        middle.addView(gap(8))
        val hint=if(call.optBoolean("video")) "Входящий видеозвонок" else "Входящий аудиозвонок"
        middle.addView(label(hint,15f,"#B9C9E8"))
        root.addView(middle,LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,0,1f))
        val actions=LinearLayout(activity).apply {
            orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER
            addView(action("Отклонить",false,decline),LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f))
            addView(action("Принять",true,accept),LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f))
        }
        root.addView(actions,LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT))
        return root
    }
}
