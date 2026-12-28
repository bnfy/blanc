// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.TextUtils;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.BlancSpaces.SavedGroup;
import org.chromium.blanc.spaces.BlancSpaces.SavedSet;
import org.chromium.blanc.spaces.BlancSpaces.SavedTab;
import org.chromium.blanc.spaces.SpacesController;
import org.chromium.blanc.tabs.GroupColors;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Review another device's groups and tabs, then bring a one-time copy to this phone. */
@NullMarked
public final class BringSpaceSheet {
    private final JSONObject mRemote;
    private final SpaceSyncView mView;
    private @Nullable SavedSet mPreview;

    public BringSpaceSheet(Activity activity, JSONObject remote) {
        mRemote = remote;
        mView = new SpaceSyncView(activity);
        mView.dialog.setOnDismissListener(d -> {
            mPreview = null;
            mView.list.removeAllViews();
        });
    }

    public void show() {
        mView.dialog.show();
        load();
    }

    private void load() {
        mView.loading();
        SyncedSpaces.ask("spaces.previewSpace", new JSONArray().put(mRemote.optString("id")).toString(), value -> {
            if (!mView.dialog.isShowing()) return;
            try {
                mPreview = value == null ? null : set(value);
            } catch (JSONException e) {
                mPreview = null;
            }
            render(null);
        });
    }

    private void render(@Nullable String error) {
        mView.list.removeAllViews();
        String device = mRemote.optString("device");
        SavedSet preview = mPreview;
        String source = mView.context.getString(R.string.blanc_spaces_on_device, device);
        if (preview != null) source += "\n" + mView.tabs(preview.tabs.size());
        LinearLayout header = mView.row(mView.card(), mRemote.optString("name"), source);
        mView.display(header.findViewById(R.id.blanc_sync_row_title));
        mView.tile(header, mRemote.optString("color"), mRemote.optString("symbol"), 56);
        if (preview == null) {
            mView.unavailable(this::load);
            return;
        }
        sections(preview);
        SpacesController spaces = SpacesController.current();
        boolean full = spaces != null && spaces.library().spaces.size() >= BlancSpaces.LIMIT;
        if (full) mView.error(mView.localLimit());
        else if (error != null) mView.error(error);
        mView.note(mView.list, mView.context.getString(R.string.blanc_bring_space_copy_note, device));
        TextView bring = mView.primary(R.string.blanc_bring_space_action_android, v -> bring());
        bring.setEnabled(!full && !preview.tabs.isEmpty());
        bring.setAlpha(bring.isEnabled() ? 1f : 0.45f);
    }

    /** Keep group order and a separate card for ungrouped tabs. No site or icon requests. */
    private void sections(SavedSet preview) {
        Map<String, List<SavedTab>> groups = new HashMap<>();
        for (SavedGroup group : preview.groups) groups.put(group.id, new ArrayList<>());
        List<SavedTab> loose = new ArrayList<>();
        for (SavedTab tab : preview.tabs) {
            List<SavedTab> group = tab.groupId == null ? null : groups.get(tab.groupId);
            (group == null ? loose : group).add(tab);
        }
        for (SavedGroup group : preview.groups) {
            List<SavedTab> tabs = groups.get(group.id);
            if (tabs == null || tabs.isEmpty()) continue;
            TextView title = mView.heading(mView.list, group.name);
            String color = GroupColors.sanitize(group.color);
            GradientDrawable dot = new GradientDrawable();
            dot.setShape(GradientDrawable.OVAL);
            dot.setSize(mView.dp(10), mView.dp(10));
            if (color != null) dot.setColor(Color.parseColor(color));
            else dot.setStroke(mView.dp(1), title.getCurrentTextColor());
            title.setCompoundDrawablesRelativeWithIntrinsicBounds(dot, null, null, null);
            title.setCompoundDrawablePadding(mView.dp(8));
            tabs(tabs);
        }
        if (!loose.isEmpty()) tabs(loose);
    }

    private void tabs(List<SavedTab> tabs) {
        LinearLayout card = mView.card();
        for (SavedTab tab : tabs) {
            String title = tab.title.isEmpty() ? tab.url : tab.title;
            String host = Uri.parse(tab.url).getHost();
            LinearLayout row = mView.row(card, title, title.equals(host) ? null : host);
            TextView name = row.findViewById(R.id.blanc_sync_row_title);
            name.setMaxLines(2);
            name.setEllipsize(TextUtils.TruncateAt.END);
            TextView domain = row.findViewById(R.id.blanc_sync_row_value);
            domain.setMaxLines(1);
            domain.setEllipsize(TextUtils.TruncateAt.MIDDLE);
            if (tab.pinned) {
                mView.icon(row, R.drawable.blanc_sync_pin, IslandTheme.accent(row));
                name.setContentDescription(title + ", " + mView.context.getString(R.string.blanc_rail_marker_pinned));
            } else {
                mView.icon(row, R.drawable.blanc_palette_globe, domain.getCurrentTextColor());
            }
        }
    }

    private void bring() {
        SpacesController spaces = SpacesController.current();
        SavedSet preview = mPreview;
        if (spaces == null || preview == null) {
            render(mView.context.getString(R.string.blanc_shared_spaces_unavailable));
            return;
        }
        BlancSpaces.Result result = spaces.bring(mRemote.optString("name"), mRemote.optString("color"),
                mRemote.optString("symbol"), preview);
        if (result == BlancSpaces.Result.OK) {
            mView.dialog.dismiss();
        } else {
            render(mView.context.getString(result == BlancSpaces.Result.DUPLICATE_NAME
                    ? R.string.blanc_ws_error_duplicate_name : R.string.blanc_shared_spaces_unavailable));
        }
    }

    /** Fresh tabs and no link, so later changes on the other device don't reach this copy. */
    static BlancSpaces.SavedSet set(JSONObject projection) throws JSONException {
        BlancSpaces.SavedSet set = new BlancSpaces.SavedSet();
        JSONArray groups = projection.getJSONArray("groups");
        for (int i = 0; i < groups.length(); i++) {
            JSONObject group = groups.getJSONObject(i);
            set.groups.add(new BlancSpaces.SavedGroup(group.getString("id"), group.optString("name"),
                    group.isNull("color") ? null : group.optString("color"), group.optBoolean("collapsed")));
        }
        JSONArray urls = projection.getJSONArray("urls");
        JSONArray meta = projection.getJSONArray("meta");
        JSONArray pinned = projection.getJSONArray("pinned");
        JSONArray groupIds = projection.getJSONArray("groupIds");
        for (int i = 0; i < urls.length(); i++) {
            set.tabs.add(new BlancSpaces.SavedTab("r" + i, urls.getString(i), meta.getJSONObject(i).optString("title"),
                    pinned.optBoolean(i), groupIds.isNull(i) ? null : groupIds.optString(i)));
        }
        return set;
    }
}
