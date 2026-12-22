package com.craftclicks.naijalife3d;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The device test recorder exists only in debug builds (src/debug); a release build has no such class.
        try {
            registerPlugin(Class.forName("com.craftclicks.naijalife3d.NaijaPerfPlugin").asSubclass(Plugin.class));
        } catch (ClassNotFoundException e) { /* release build */ }
        super.onCreate(savedInstanceState);
    }
}
