package com.craftclicks.naijalife3d;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Debug;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** Device test recorder, debug builds only (src/debug): memory readings, and the report file. Nothing leaves the phone by itself. */
@CapacitorPlugin(name = "NaijaPerf")
public class NaijaPerfPlugin extends Plugin {

    private File reportFile(PluginCall call) {
        String name = call.getString("name", "");
        if (name == null || !name.matches("[A-Za-z0-9_-]+\\.json")) return null;
        File dir = new File(getContext().getExternalFilesDir(null), "perf");
        dir.mkdirs();
        return new File(dir, name);
    }

    @PluginMethod
    public void sample(PluginCall call) {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(info);
        JSObject out = new JSObject();
        out.put("phoneFreeMB", info.availMem / 1048576);
        out.put("phoneTotalMB", info.totalMem / 1048576);
        out.put("phoneLowMemory", info.lowMemory);
        // The app process only. The web page runs in a separate process, which Android does not let an app measure.
        out.put("appProcessMB", Debug.getPss() / 1024);
        Intent b = getContext().registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (b != null) {
            out.put("batteryC", b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0);
            out.put("batteryPct", b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1));
        }
        call.resolve(out);
    }

    @PluginMethod
    public void save(PluginCall call) {
        File f = reportFile(call);
        String text = call.getString("text");
        if (f == null || text == null) { call.reject("bad report"); return; }
        try {
            // written beside the report, then renamed: a crash never leaves half a file
            File part = new File(f.getPath() + ".part");
            try (FileOutputStream s = new FileOutputStream(part)) { s.write(text.getBytes(StandardCharsets.UTF_8)); }
            if (!part.renameTo(f)) { call.reject("could not write the report"); return; }
            JSObject out = new JSObject();
            out.put("path", f.getPath());
            call.resolve(out);
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    @PluginMethod
    public void share(PluginCall call) {
        File f = reportFile(call);
        if (f == null || !f.exists()) { call.reject("no report yet"); return; }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(Intent.createChooser(i, "Share performance report"));
        call.resolve();
    }
}
