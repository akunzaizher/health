package com.vitallite.health;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.vitallite.health.pedometer.BackgroundPedometerPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundPedometerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
