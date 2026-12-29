// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.settings;

import android.app.Activity;
import android.app.Dialog;
import android.content.res.Configuration;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.KeyEvent;
import android.view.LayoutInflater;
import android.view.View;
import android.view.Window;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.chromium.blanc.island.R;
import org.chromium.build.annotations.NullMarked;

import java.text.NumberFormat;
import java.util.List;

/**
 * Settings → Privacy → Allowed sites: where Blanc Blocker is off. The iPhone's page (a list with a
 * remove button on each site, an address field and an Add button) as a full-screen dialog, so it needs
 * no Settings sub-page of Chromium's (docs/android/a5a-settings-spike.md, R8).
 */
@NullMarked
public final class AllowedSitesDialog {
    /** The list's storage; the app's is the blocker's profile preference. */
    public interface Backend {
        List<String> sites();

        void setAllowed(String host, boolean allow);
    }

    private final LayoutInflater mInflater;
    private final Backend mBackend;
    private final Dialog mDialog;
    private final LinearLayout mList;
    private final LinearLayout mSites;
    private final EditText mField;
    private final TextView mError;
    private final TextView mTitle;

    public AllowedSitesDialog(Activity activity, int overlay, Backend backend) {
        mBackend = backend;
        mDialog = new Dialog(activity, android.R.style.Theme_DeviceDefault_DayNight);
        mDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        mDialog.getContext().getTheme().applyStyle(overlay, true);
        mInflater = LayoutInflater.from(mDialog.getContext());
        View screen = mInflater.inflate(R.layout.blanc_settings_allowed, null);
        mList = screen.findViewById(R.id.blanc_allowed_list);
        mSites = screen.findViewById(R.id.blanc_allowed_sites);
        mField = screen.findViewById(R.id.blanc_allowed_field);
        mError = screen.findViewById(R.id.blanc_allowed_error);
        mTitle = screen.findViewById(R.id.blanc_allowed_title);
        screen.findViewById(R.id.blanc_allowed_back).setOnClickListener(v -> mDialog.dismiss());
        View addButton = screen.findViewById(R.id.blanc_allowed_add);
        addButton.setOnClickListener(v -> add());
        addButton.setEnabled(false);
        addButton.setAlpha(0.45f);
        mField.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                boolean ready = !s.toString().trim().isEmpty();
                addButton.setEnabled(ready);
                addButton.setAlpha(ready ? 1f : 0.45f);
                clearError();
            }
        });
        mField.setOnEditorActionListener((v, actionId, event) -> {
            if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER) {
                if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) add();
                return true;
            }
            if (actionId != EditorInfo.IME_ACTION_DONE) return false;
            add();
            return true;
        });
        mDialog.setContentView(screen);
        Window window = mDialog.getWindow();
        if (window != null) {
            int mode = screen.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            boolean light = mode != Configuration.UI_MODE_NIGHT_YES;
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(light);
            bars.setAppearanceLightNavigationBars(light);
        }
    }

    public void show() {
        render();
        mDialog.show();
    }

    public View root() {
        return mList;
    }

    private void add() {
        AllowedSites.Result result = AllowedSites.add(mBackend.sites(), mField.getText().toString());
        if (result.error == AllowedSites.Problem.INVALID) {
            showError(R.string.blanc_ios_settings_invalid_site);
            return;
        }
        if (result.error == AllowedSites.Problem.DUPLICATE) {
            showError(R.string.blanc_ios_settings_duplicate_site);
            return;
        }
        // AllowedSites.add appends the new host last.
        mBackend.setAllowed(result.sites.get(result.sites.size() - 1), true);
        mField.setText("");
        render();
    }

    private void showError(int message) {
        mError.setText(message);
        mError.setVisibility(View.VISIBLE);
    }

    private void clearError() {
        mError.setVisibility(View.GONE);
        mError.setText("");
    }

    private void render() {
        mSites.removeAllViews();
        List<String> sites = mBackend.sites();
        String title = mTitle.getContext().getString(R.string.blanc_ios_settings_exceptions)
                + " · " + NumberFormat.getIntegerInstance().format(sites.size());
        mTitle.setText(title);
        for (String host : sites) {
            View row = mInflater.inflate(R.layout.blanc_settings_allowed_site, mSites, false);
            TextView name = row.findViewById(R.id.blanc_allowed_host);
            name.setText(host);
            View remove = row.findViewById(R.id.blanc_allowed_remove);
            remove.setContentDescription(
                    row.getContext().getString(R.string.blanc_ios_settings_remove_site) + ": " + host);
            remove.setOnClickListener(v -> {
                mBackend.setAllowed(host, false);
                clearError();
                render();
            });
            mSites.addView(row);
        }
    }
}
