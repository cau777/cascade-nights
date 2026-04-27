package com.cau77.cascadenights;

import android.annotation.SuppressLint;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONTokener;

import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "HiddenWebView")
public class HiddenWebViewPlugin extends Plugin {
  @PluginMethod
  public void renderPage(PluginCall call) {
    String url = call.getString("url");
    if (url == null || url.isEmpty()) {
      call.reject("url is required");
      return;
    }

    final int settleMs = Math.max(0, call.getInt("settleMs", 2000));
    final int timeoutMs = Math.max(5000, call.getInt("timeoutMs", 30000));

    if (getActivity() == null) {
      call.reject("Activity not available");
      return;
    }

    getActivity().runOnUiThread(() -> startRender(call, url, settleMs, timeoutMs));
  }

  @SuppressLint({"SetJavaScriptEnabled"})
  private void startRender(PluginCall call, String url, int settleMs, int timeoutMs) {
    WebView webView = new WebView(getActivity());
    Handler handler = new Handler(Looper.getMainLooper());
    AtomicBoolean finished = new AtomicBoolean(false);
    int[] statusCode = new int[] {200};

    Runnable timeout = () -> {
      if (!finished.compareAndSet(false, true)) {
        return;
      }

      cleanupWebView(webView);
      call.reject("render timeout");
    };
    handler.postDelayed(timeout, timeoutMs);

    WebSettings settings = webView.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setLoadsImagesAutomatically(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      settings.setSafeBrowsingEnabled(true);
    }

    webView.setWebViewClient(new WebViewClient() {
      @Override
      public void onReceivedHttpError(
        WebView view,
        WebResourceRequest request,
        WebResourceResponse errorResponse
      ) {
        if (request != null && request.isForMainFrame() && errorResponse != null) {
          statusCode[0] = errorResponse.getStatusCode();
        }
      }

      @Override
      public void onReceivedError(
        WebView view,
        WebResourceRequest request,
        android.webkit.WebResourceError error
      ) {
        if (request != null && !request.isForMainFrame()) {
          return;
        }

        if (!finished.compareAndSet(false, true)) {
          return;
        }

        handler.removeCallbacks(timeout);
        cleanupWebView(webView);

        if (error != null) {
          CharSequence description = error.getDescription();
          call.reject(description != null ? description.toString() : "webview load error");
          return;
        }

        call.reject("webview load error");
      }

      @Override
      public void onPageFinished(WebView view, String loadedUrl) {
        handler.postDelayed(() -> {
          if (!finished.compareAndSet(false, true)) {
            return;
          }

          view.evaluateJavascript(
            "(function(){return document.documentElement ? document.documentElement.outerHTML : '';})()",
            value -> {
              handler.removeCallbacks(timeout);
              String html = decodeJavascriptValue(value);

              JSObject result = new JSObject();
              result.put("body", html);
              result.put("status", statusCode[0]);
              result.put("bytes", html.length());

              cleanupWebView(webView);
              call.resolve(result);
            }
          );
        }, settleMs);
      }
    });

    webView.loadUrl(url);
  }

  private static String decodeJavascriptValue(String value) {
    if (value == null || "null".equals(value)) {
      return "";
    }

    try {
      Object decoded = new JSONTokener(value).nextValue();
      if (decoded instanceof String) {
        return (String) decoded;
      }
    } catch (Exception ignored) {
      // fall through
    }

    return value;
  }

  private static void cleanupWebView(WebView webView) {
    try {
      webView.stopLoading();
      webView.setWebViewClient(null);
      webView.destroy();
    } catch (Exception ignored) {
      // best effort cleanup
    }
  }
}
