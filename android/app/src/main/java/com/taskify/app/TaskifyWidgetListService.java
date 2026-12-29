package com.taskify.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/**
 * RemoteViewsService providing a unified, minimal glass scrollable feed of all Tasks & Habits.
 */
public class TaskifyWidgetListService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new TaskifyWidgetViewsFactory(this.getApplicationContext(), intent);
    }
}

class TaskifyWidgetViewsFactory implements RemoteViewsService.RemoteViewsFactory {
    private final Context context;
    private final String feedType;
    private final List<ListItem> items = new ArrayList<>();

    static class ListItem {
        final String id;
        final String title;
        final String type;
        final String meta;
        final boolean done;

        ListItem(String id, String title, String type, String meta, boolean done) {
            this.id = id;
            this.title = title;
            this.type = type;
            this.meta = meta;
            this.done = done;
        }
    }

    public TaskifyWidgetViewsFactory(Context context, Intent intent) {
        this.context = context;
        String type = null;
        if (intent != null) {
            type = intent.getStringExtra("feed_type");
            if (type == null && intent.getData() != null) {
                type = intent.getData().getQueryParameter("feed_type");
            }
        }
        this.feedType = (type != null) ? type : "all";
    }

    @Override
    public void onCreate() {
        loadData();
    }

    @Override
    public void onDataSetChanged() {
        loadData();
    }

    private void loadData() {
        List<ListItem> pending = new ArrayList<>();
        List<ListItem> completed = new ArrayList<>();

        try {
            TaskifyWidgetProvider.checkAndRolloverDailyRoutines(context);
            SharedPreferences prefs = context.getSharedPreferences(TaskifyWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);

            if (!"habits".equals(feedType)) {
                String tasksJson = prefs.getString("all_tasks_json", "[]");
                JSONArray tasksArr = new JSONArray(tasksJson);
                for (int i = 0; i < tasksArr.length(); i++) {
                    JSONObject obj = tasksArr.getJSONObject(i);
                    String id = obj.optString("id");
                    String title = obj.optString("title", "Task");
                    boolean done = obj.optBoolean("done", false);
                    if (!id.isEmpty()) {
                        ListItem item = new ListItem(id, title, "task", "", done);
                        if (done) completed.add(item);
                        else pending.add(item);
                    }
                }
            }

            if (!"tasks".equals(feedType)) {
                String habitsJson = prefs.getString("all_habits_json", "[]");
                JSONArray habitsArr = new JSONArray(habitsJson);
                for (int i = 0; i < habitsArr.length(); i++) {
                    JSONObject obj = habitsArr.getJSONObject(i);
                    String id = obj.optString("id");
                    String title = obj.optString("title", "Habit");
                    boolean done = obj.optBoolean("done", false);
                    String progress = obj.optString("progress", "");
                    String badge = progress.isEmpty() ? "" : progress.split(" ")[0];
                    if (!id.isEmpty()) {
                        ListItem item = new ListItem(id, title, "habit", badge, done);
                        if (done) completed.add(item);
                        else pending.add(item);
                    }
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

        List<ListItem> combined = new ArrayList<>(pending.size() + completed.size());
        combined.addAll(pending);
        combined.addAll(completed);

        synchronized (items) {
            items.clear();
            items.addAll(combined);
        }
    }

    @Override
    public void onDestroy() {
        synchronized (items) {
            items.clear();
        }
    }

    @Override
    public int getCount() {
        synchronized (items) {
            return items.size();
        }
    }

    @Override
    public RemoteViews getViewAt(int position) {
        ListItem item = null;
        synchronized (items) {
            if (position >= 0 && position < items.size()) {
                item = items.get(position);
            }
        }
        if (item == null) return null;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.taskify_widget_list_item);
        views.setTextViewText(R.id.item_title, item.title);
        boolean hasMeta = item.meta != null && !item.meta.isEmpty();
        views.setViewVisibility(R.id.item_meta, hasMeta ? android.view.View.VISIBLE : android.view.View.GONE);
        if (hasMeta) {
            views.setTextViewText(R.id.item_meta, item.meta);
        }

        if (item.done) {
            views.setInt(R.id.item_root, "setBackgroundResource", R.drawable.taskify_widget_pill_completed);
            views.setTextColor(R.id.item_title, 0xFF7A7A84);
            views.setTextColor(R.id.item_meta, 0xFF6B6B74);
            views.setImageViewResource(R.id.item_check, R.drawable.taskify_widget_ic_check_orange);
        } else {
            views.setInt(R.id.item_root, "setBackgroundResource", R.drawable.taskify_widget_pill_pending);
            views.setTextColor(R.id.item_title, 0xFFFFFFFF);
            views.setTextColor(R.id.item_meta, 0xFFC4C4CE);
            views.setImageViewResource(R.id.item_check, R.drawable.taskify_widget_ic_circle_unchecked);
        }

        Intent fillInIntent = new Intent();
        fillInIntent.putExtra(TaskifyWidgetProvider.EXTRA_ITEM_ID, item.id);
        fillInIntent.putExtra(TaskifyWidgetProvider.EXTRA_ITEM_TYPE, item.type);
        fillInIntent.putExtra(TaskifyWidgetProvider.EXTRA_ITEM_INDEX, position);
        fillInIntent.setData(Uri.parse("taskify://widget/fill/" + item.type + "/" + item.id));
        views.setOnClickFillInIntent(R.id.item_root, fillInIntent);
        views.setOnClickFillInIntent(R.id.item_check, fillInIntent);

        return views;
    }

    @Override
    public RemoteViews getLoadingView() {
        return null;
    }

    @Override
    public int getViewTypeCount() {
        return 1;
    }

    @Override
    public long getItemId(int position) {
        synchronized (items) {
            if (position >= 0 && position < items.size()) {
                return items.get(position).id.hashCode();
            }
        }
        return position;
    }

    @Override
    public boolean hasStableIds() {
        return true;
    }
}
