package com.fge.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppThemePlugin.class);
        registerPlugin(FgeSyncPlugin.class);
        registerPlugin(FgeReleasePlugin.class);
        registerPlugin(FgeTtsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
