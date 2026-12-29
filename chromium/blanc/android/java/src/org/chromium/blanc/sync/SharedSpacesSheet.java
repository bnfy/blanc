// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.os.Build;
import android.view.View;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpacesController;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Review which local Spaces will join the library. Rejoining doesn't take a new slot. */
@NullMarked
public final class SharedSpacesSheet {
    private final SpaceSyncView mView;
    private final Runnable mDone;
    private final Map<String, String> mChosen = new HashMap<>();
    private final Set<String> mSeen = new HashSet<>();
    private JSONObject mPreview = new JSONObject();
    private @Nullable String mError;

    public SharedSpacesSheet(Activity activity, Runnable done) {
        mView = new SpaceSyncView(activity);
        mDone = done;
    }

    public void show() {
        mView.dialog.show();
        load();
    }

    private void load() {
        mView.loading();
        SyncedSpaces.ask("spaces.preview", "[{\"local\":true}]", value -> {
            if (!mView.dialog.isShowing()) return;
            JSONArray choices = value == null ? null : value.optJSONArray("choices");
            if (value == null || choices == null) {
                mView.list.removeAllViews();
                mView.unavailable(this::load);
                return;
            }
            mPreview = value;
            Map<String, String> next = new HashMap<>();
            for (int i = 0; i < choices.length(); i++) {
                JSONObject row = choices.optJSONObject(i);
                if (row == null || row.optBoolean("shared")) continue;
                String id = row.optString("id");
                // A reload after saving This Phone or retrying must respect opt-outs.
                if (!mSeen.add(id) && !mChosen.containsKey(id)) continue;
                if (row.optBoolean("rejoin")) next.put(id, mChosen.getOrDefault(id, "rejoin"));
                else if (row.isNull("reason")) next.put(id, "copy");
            }
            mChosen.clear();
            mChosen.putAll(next);
            render(choices);
        });
    }

    private int room() {
        int copies = 0;
        for (String mode : mChosen.values()) if ("copy".equals(mode)) copies++;
        return mPreview.optInt("count") + copies;
    }

    private void render(JSONArray choices) {
        mView.list.removeAllViews();
        LinearLayout intro = mView.card();
        intro.setShowDividers(LinearLayout.SHOW_DIVIDER_NONE);
        mView.display(mView.heading(intro, mView.context.getString(R.string.blanc_shared_spaces_title)));
        TextView body = mView.note(intro, mView.context.getString(R.string.blanc_shared_spaces_explanation));
        TextView count = mView.heading(intro, "");
        count.setAccessibilityHeading(false);
        count.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        ProgressBar bar = new ProgressBar(mView.context, null, android.R.attr.progressBarStyleHorizontal);
        int limit = mPreview.optInt("limit", BlancSpaces.LIMIT);
        bar.setMax(limit);
        bar.setPaddingRelative(body.getPaddingStart(), mView.dp(6), body.getPaddingEnd(), mView.dp(16));
        bar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        intro.addView(bar);

        SpacesController spaces = SpacesController.current();
        LinearLayout list = mView.card();
        if (mError != null) mView.error(mError);
        if (choices.length() > 0) {
            mView.note(mView.list, mView.context.getString(R.string.blanc_shared_spaces_account_line));
        }
        TextView confirm = mView.primary(mPreview.optBoolean("enabled")
                ? R.string.blanc_ws_editor_done : R.string.blanc_shared_spaces_confirm, v -> confirm());
        int ink = count.getCurrentTextColor();
        Runnable update = () -> {
            int total = room();
            int danger = mView.context.getColor(R.color.blanc_settings_error);
            count.setText(mView.context.getString(R.string.blanc_shared_spaces_count,
                    String.valueOf(total), String.valueOf(limit)));
            count.setTextColor(total > limit ? danger : ink);
            bar.setProgressTintList(ColorStateList.valueOf(total > limit ? danger : IslandTheme.accent(bar)));
            bar.setProgress(total);
            confirm.setEnabled(total <= limit);
            confirm.setAlpha(confirm.isEnabled() ? 1f : 0.45f);
        };
        for (int i = 0; i < choices.length(); i++) {
            JSONObject row = choices.optJSONObject(i);
            if (row != null) choice(list, row, update);
        }
        if (spaces != null && spaces.library().shownId == null) {
            LinearLayout save = mView.row(list, mView.context.getString(R.string.blanc_shared_spaces_save_this_phone), null);
            mView.icon(save, R.drawable.blanc_spaces_phone, IslandTheme.accent(save));
            ((TextView) save.findViewById(R.id.blanc_sync_row_title)).setTextColor(IslandTheme.accent(save));
            if (spaces.library().spaces.size() >= BlancSpaces.LIMIT) {
                save.setAlpha(0.5f);
                save.setEnabled(false);
                mView.note(list, mView.localLimit());
            } else {
                save.setOnClickListener(v -> {
                    // The name arrives later, and a second tap would save a second Space.
                    save.setEnabled(false);
                    SyncedSpaces.ask("sync.status", "[]", status -> {
                        // Only a chosen name: the one an Android phone publishes is always "Android".
                        String chosen = status == null ? null : status.optString("deviceName", "");
                        String name = SpacesController.thisPhoneSpaceName(
                                chosen, Build.MODEL, mView.context.getString(R.string.blanc_spaces_this_phone));
                        mError = spaces.saveThisPhone(name) == null ? mView.localLimit() : null;
                        if (mView.dialog.isShowing()) load();
                    });
                });
            }
        }
        if (list.getChildCount() == 0) list.setVisibility(View.GONE);
        update.run();
    }

    private void choice(LinearLayout list, JSONObject space, Runnable update) {
        String id = space.optString("id");
        String name = space.optString("name");
        boolean shared = space.optBoolean("shared");
        boolean rejoin = space.optBoolean("rejoin") && !shared;
        boolean blocked = !space.isNull("reason") && !rejoin && !shared;
        String detail = mView.tabs(space.optInt("tabCount"));
        if (shared) detail += " · " + mView.context.getString(R.string.blanc_shared_spaces_shared);
        LinearLayout item = new LinearLayout(mView.context);
        item.setOrientation(LinearLayout.VERTICAL);
        list.addView(item);
        LinearLayout row = mView.row(item, name, detail);
        SpacesController spaces = SpacesController.current();
        BlancSpaces.Space local = spaces == null ? null : spaces.library().space(id);
        if (local != null) mView.tile(row, local.color, local.symbol, 40);
        // TalkBack gets the full label and checked state from one native control.
        row.findViewById(R.id.blanc_sync_row_title).setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.findViewById(R.id.blanc_sync_row_value).setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        CheckBox box = new CheckBox(mView.context);
        box.setContentDescription(name + ", " + detail);
        box.setChecked(shared || mChosen.containsKey(id));
        box.setEnabled(!shared && !blocked);
        row.addView(box);
        if (blocked) {
            row.setAlpha(0.62f);
            String reason = "limit".equals(space.optString("reason"))
                    ? mView.context.getString(R.string.blanc_shared_spaces_count,
                            String.valueOf(mPreview.optInt("count")), String.valueOf(mPreview.optInt("limit")))
                    : mView.context.getString(R.string.blanc_shared_spaces_full);
            TextView note = mView.note(item, reason);
            note.setPaddingRelative(note.getPaddingStart(), 0, note.getPaddingEnd(), mView.dp(12));
        }
        if (!box.isEnabled()) return;
        row.setOnClickListener(v -> box.performClick());
        row.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.setFocusable(false);
        RadioGroup modes = rejoin ? modes(item, id, update) : null;
        box.setOnCheckedChangeListener((v, on) -> {
            if (on) mChosen.put(id, rejoin ? "rejoin" : "copy");
            else mChosen.remove(id);
            if (modes != null) {
                modes.setVisibility(on ? View.VISIBLE : View.GONE);
                if (on) modes.check(modes.getChildAt(0).getId());
            }
            update.run();
        });
    }

    private RadioGroup modes(LinearLayout item, String id, Runnable update) {
        RadioGroup group = new RadioGroup(mView.context);
        group.setPaddingRelative(mView.dp(12), 0, mView.dp(12), mView.dp(8));
        group.setOrientation(RadioGroup.HORIZONTAL);
        for (String mode : new String[] {"rejoin", "copy"}) {
            RadioButton button = new RadioButton(mView.context);
            button.setTextAppearance(R.style.BlancTextAction);
            button.setId(View.generateViewId());
            button.setText("rejoin".equals(mode) ? R.string.blanc_shared_spaces_rejoin : R.string.blanc_shared_spaces_copy);
            button.setMinHeight(mView.dp(48));
            button.setChecked(mode.equals(mChosen.get(id)));
            button.setOnCheckedChangeListener((v, checked) -> {
                if (checked) {
                    mChosen.put(id, mode);
                    update.run();
                }
            });
            group.addView(button, new RadioGroup.LayoutParams(0, RadioGroup.LayoutParams.WRAP_CONTENT, 1));
        }
        group.setVisibility(mChosen.containsKey(id) ? View.VISIBLE : View.GONE);
        item.addView(group);
        return group;
    }

    private void confirm() {
        try {
            JSONArray selections = new JSONArray();
            for (Map.Entry<String, String> entry : mChosen.entrySet()) {
                selections.put(new JSONObject().put("id", entry.getKey()).put("mode", entry.getValue()));
            }
            String args = new JSONArray().put(new JSONObject().put("enabled", true).put("selections", selections)).toString();
            mView.loading();
            SyncedSpaces.ask("spaces.apply", args, value -> {
                if (value != null && value.optBoolean("ok")) {
                    mView.dialog.dismiss();
                    mDone.run();
                    return;
                }
                if (!mView.dialog.isShowing()) return;
                String code = value == null ? "" : value.optString("error");
                mError = mView.context.getString("full".equals(code) ? R.string.blanc_shared_spaces_full
                        : R.string.blanc_shared_spaces_unavailable);
                load();
            });
        } catch (JSONException e) {
            mView.error(mView.context.getString(R.string.blanc_shared_spaces_unavailable));
        }
    }
}
