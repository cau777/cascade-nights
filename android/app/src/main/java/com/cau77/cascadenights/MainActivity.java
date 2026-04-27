package com.cau77.cascadenights;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(HiddenWebViewPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
