package com.calmtools.app.engines

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import com.calmtools.app.core.OutputNaming
import java.io.File
import java.nio.ByteBuffer

/**
 * Zero-dependency Android SDK video remuxing engine using MediaExtractor + MediaMuxer.
 * Handles lossless trim, merge, loop, rotate (orientation hint), audio strip/replace, and remux.
 */
object VideoEngine {

    fun trim(context: Context, uri: Uri, startSec: Float, endSec: Float): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val outFile = File(context.cacheDir, "vid_trim_${System.currentTimeMillis()}.mp4")
        var maxDurationUs = 0L
        val probe = MediaExtractor()
        try {
            probe.setDataSource(context, uri, null)
            for (i in 0 until probe.trackCount) {
                val fmt = probe.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME).orEmpty()
                if ((mime.startsWith("video/") || mime.startsWith("audio/")) && fmt.containsKey(MediaFormat.KEY_DURATION)) {
                    val d = fmt.getLong(MediaFormat.KEY_DURATION)
                    if (d > maxDurationUs) maxDurationUs = d
                }
            }
        } finally {
            probe.release()
        }
        var startUs = (startSec.toDouble() * 1_000_000.0).toLong().coerceAtLeast(0L)
        var endUs = (endSec.toDouble() * 1_000_000.0).toLong().coerceAtLeast(0L)
        if (maxDurationUs > 0L) {
            startUs = startUs.coerceIn(0L, maxDurationUs)
            endUs = endUs.coerceIn(0L, maxDurationUs)
        }
        require(endUs > startUs) { "End time must be greater than start time." }
        remuxSingle(
            context = context,
            uri = uri,
            outFile = outFile,
            startUs = startUs,
            endUs = endUs,
            includeAudio = true,
            orientationDeg = null,
            loops = 1
        )
        val cfg = "trim_${(startUs / 1_000_000L)}s_to_${(endUs / 1_000_000L)}s"
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, cfg, "mp4"), "video/mp4")
    }

    fun rotate(context: Context, uri: Uri, degrees: Int): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val outFile = File(context.cacheDir, "vid_rot_${System.currentTimeMillis()}.mp4")
        remuxSingle(context, uri, outFile, 0L, Long.MAX_VALUE, true, degrees, 1)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, "rotated_${degrees}deg", "mp4"), "video/mp4")
    }

    fun loop(context: Context, uri: Uri, loops: Int): EngineOutput {
        val n = loops.coerceIn(2, 10)
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val outFile = File(context.cacheDir, "vid_loop_${System.currentTimeMillis()}.mp4")
        remuxSingle(context, uri, outFile, 0L, Long.MAX_VALUE, true, null, n)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, "loop_${n}x", "mp4"), "video/mp4")
    }

    fun muteOrRemux(context: Context, uri: Uri, includeAudio: Boolean, configLabel: String): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val outFile = File(context.cacheDir, "vid_rmx_${System.currentTimeMillis()}.mp4")
        remuxSingle(context, uri, outFile, 0L, Long.MAX_VALUE, includeAudio, null, 1)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, configLabel, "mp4"), "video/mp4")
    }

    fun merge(context: Context, uris: List<Uri>): EngineOutput {
        require(uris.size >= 2) { "Select at least 2 videos to merge." }
        val firstName = MediaStoreHelper.getDisplayName(context, uris.first())
        val outFile = File(context.cacheDir, "vid_merge_${System.currentTimeMillis()}.mp4")
        val muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)

        val firstExt = MediaExtractor().apply { setDataSource(context, uris.first(), null) }
        val trackMap = mutableMapOf<String, Int>()
        try {
            for (i in 0 until firstExt.trackCount) {
                val fmt = firstExt.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME).orEmpty()
                if (mime.startsWith("video/") && !trackMap.containsKey("video")) {
                    trackMap["video"] = muxer.addTrack(fmt)
                } else if (mime.startsWith("audio/") && !trackMap.containsKey("audio")) {
                    trackMap["audio"] = muxer.addTrack(fmt)
                }
            }
            muxer.start()

            val buffer = ByteBuffer.allocate(1 * 1024 * 1024)
            val info = MediaCodec.BufferInfo()
            var timeOffsetUs = 0L

            for (uri in uris) {
                val ext = MediaExtractor().apply { setDataSource(context, uri, null) }
                var maxPtsInClip = 0L
                try {
                    val srcToDst = mutableMapOf<Int, Int>()
                    for (i in 0 until ext.trackCount) {
                        val mime = ext.getTrackFormat(i).getString(MediaFormat.KEY_MIME).orEmpty()
                        val key = when {
                            mime.startsWith("video/") -> "video"
                            mime.startsWith("audio/") -> "audio"
                            else -> null
                        }
                        if (key != null && trackMap.containsKey(key) && !srcToDst.containsValue(trackMap[key])) {
                            ext.selectTrack(i)
                            srcToDst[i] = trackMap[key]!!
                        }
                    }
                    while (true) {
                        val sampleSize = ext.readSampleData(buffer, 0)
                        if (sampleSize < 0) break
                        val srcTrack = ext.sampleTrackIndex
                        val dstTrack = srcToDst[srcTrack]
                        if (dstTrack != null) {
                            val pts = ext.sampleTime.coerceAtLeast(0L)
                            if (pts > maxPtsInClip) maxPtsInClip = pts
                            info.offset = 0
                            info.size = sampleSize
                            info.presentationTimeUs = timeOffsetUs + pts
                            info.flags = if ((ext.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                                MediaCodec.BUFFER_FLAG_KEY_FRAME
                            } else 0
                            muxer.writeSampleData(dstTrack, buffer, info)
                        }
                        ext.advance()
                    }
                    timeOffsetUs += maxPtsInClip + 33_333L
                } finally {
                    ext.release()
                }
            }
        } finally {
            firstExt.release()
            muxer.stop()
            muxer.release()
        }

        return EngineOutput(outFile, OutputNaming.buildOutputFileName(firstName, "merged_${uris.size}_clips", "mp4"), "video/mp4")
    }

    private fun remuxSingle(
        context: Context,
        uri: Uri,
        outFile: File,
        startUs: Long,
        endUs: Long,
        includeAudio: Boolean,
        orientationDeg: Int?,
        loops: Int
    ) {
        val extractor = MediaExtractor().apply { setDataSource(context, uri, null) }
        val muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        var muxerStarted = false

        try {
            val srcToDst = mutableMapOf<Int, Int>()
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME).orEmpty()
                val keep = mime.startsWith("video/") || (includeAudio && mime.startsWith("audio/"))
                if (keep) {
                    extractor.selectTrack(i)
                    srcToDst[i] = muxer.addTrack(fmt)
                }
            }
            require(srcToDst.isNotEmpty()) { "No playable video or audio track found." }
            if (orientationDeg != null) {
                muxer.setOrientationHint((orientationDeg % 360 + 360) % 360)
            }
            muxer.start()
            muxerStarted = true

            val buffer = ByteBuffer.allocate(1 * 1024 * 1024)
            val info = MediaCodec.BufferInfo()
            var baseOffsetUs = 0L

            for (pass in 0 until loops) {
                extractor.seekTo(startUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                var maxPts = 0L
                while (true) {
                    val sampleSize = extractor.readSampleData(buffer, 0)
                    if (sampleSize < 0) break
                    val rawPts = extractor.sampleTime
                    if (rawPts > endUs) break
                    val dst = srcToDst[extractor.sampleTrackIndex]
                    if (dst != null && rawPts >= startUs) {
                        val relPts = (rawPts - startUs).coerceAtLeast(0L)
                        if (relPts > maxPts) maxPts = relPts
                        info.offset = 0
                        info.size = sampleSize
                        info.presentationTimeUs = baseOffsetUs + relPts
                        info.flags = if ((extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                            MediaCodec.BUFFER_FLAG_KEY_FRAME
                        } else 0
                        muxer.writeSampleData(dst, buffer, info)
                    }
                    extractor.advance()
                }
                baseOffsetUs += maxPts + 33_333L
            }
        } finally {
            extractor.release()
            if (muxerStarted) muxer.stop()
            muxer.release()
        }
    }
}
