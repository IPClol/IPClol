package com.ipclol.sweep

import android.content.Context
import android.text.format.Formatter

const val DAY_MS = 24L * 60 * 60 * 1000

fun Context.size(bytes: Long): String = Formatter.formatShortFileSize(this, bytes)

fun daysAgo(time: Long, now: Long = System.currentTimeMillis()): Long = (now - time) / DAY_MS
