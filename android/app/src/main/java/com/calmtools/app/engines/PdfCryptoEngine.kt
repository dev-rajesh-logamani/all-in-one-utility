package com.calmtools.app.engines

import android.content.Context
import android.net.Uri
import com.calmtools.app.core.OutputNaming
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.AccessPermission
import com.tom_roush.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import java.io.File

/**
 * Real offline PDF encryption / decryption engine powered by PdfBox-Android.
 */
object PdfCryptoEngine {
    @Volatile
    private var initialized = false

    private fun ensureInit(context: Context) {
        if (!initialized) {
            synchronized(this) {
                if (!initialized) {
                    PDFBoxResourceLoader.init(context.applicationContext)
                    initialized = true
                }
            }
        }
    }

    fun protectPdf(context: Context, uri: Uri, userPassword: String): EngineOutput {
        val pw = userPassword.trim()
        require(pw.isNotEmpty()) { "Enter a password to protect this PDF." }
        ensureInit(context)

        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val tempIn = MediaStoreHelper.copyUriToCache(context, uri, "prot_in.pdf")
        val outFile = File(context.cacheDir, "pdf_prot_${System.currentTimeMillis()}.pdf")

        try {
            PDDocument.load(tempIn).use { doc ->
                val perms = AccessPermission().apply {
                    setCanPrint(true)
                    setCanExtractContent(true)
                }
                val policy = StandardProtectionPolicy(pw, pw, perms).apply {
                    encryptionKeyLength = 128
                }
                doc.protect(policy)
                doc.save(outFile)
            }
            return EngineOutput(
                outFile,
                OutputNaming.buildOutputFileName(origName, "protected", "pdf"),
                "application/pdf"
            )
        } finally {
            tempIn.delete()
        }
    }

    fun unlockPdf(context: Context, uri: Uri, password: String): EngineOutput {
        ensureInit(context)
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val tempIn = MediaStoreHelper.copyUriToCache(context, uri, "unlk_in.pdf")
        val outFile = File(context.cacheDir, "pdf_unlk_${System.currentTimeMillis()}.pdf")

        try {
            PDDocument.load(tempIn, password).use { doc ->
                doc.setAllSecurityToBeRemoved(true)
                doc.save(outFile)
            }
            return EngineOutput(
                outFile,
                OutputNaming.buildOutputFileName(origName, "unlocked", "pdf"),
                "application/pdf"
            )
        } finally {
            tempIn.delete()
        }
    }
}
