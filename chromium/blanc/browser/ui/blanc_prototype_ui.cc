#include "third_party/blink/public/common/input/web_mouse_event.h"
#include "blanc/services/sync_runner/sync_runner.mojom.h"
#include "chrome/browser/ui/browser_init_state.h"
#include "ui/base/accelerators/global_accelerator_listener/global_accelerator_listener.h"
#include "blanc/services/sync_runner/sync_resources.h"
#include "blanc/services/sync_runner/import_bundle_hash.h"
#include "blanc/services/sync_runner/handoff_bundle_hash.h"
#include "blanc/services/sync_runner/profile_import_bundle_hash.h"
#include "blanc/browser/profile_import/electron_cookies.h"
#include "blanc/browser/profile_import/electron_keys.h"
#include "blanc/browser/profile_import/site_data.h"
#include "base/i18n/string_compare.h"
#include "content/public/browser/storage_partition_config.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "net/base/registry_controlled_domains/registry_controlled_domain.h"
#include "net/cookies/cookie_access_result.h"
#include "net/cookies/cookie_options.h"
#include "net/cookies/cookie_util.h"
#include "net/dns/public/dns_over_https_config.h"
#include "services/network/public/mojom/cookie_manager.mojom.h"
#include "third_party/icu/source/i18n/unicode/coll.h"
#if BUILDFLAG(IS_MAC)
#include "chrome/browser/webauthn/webauthn_pref_names.h"
#else
#include "chrome/browser/spellchecker/spellcheck_custom_dictionary.h"
#include "chrome/browser/spellchecker/spellcheck_factory.h"
#include "chrome/browser/spellchecker/spellcheck_service.h"
#endif
#include "components/os_crypt/async/browser/os_crypt_async.h"
#include "components/os_crypt/async/common/encryptor.h"
#include "crypto/aes_cbc.h"
#include "third_party/boringssl/src/include/openssl/evp.h"
#include "base/files/file_enumerator.h"
#include "net/base/data_url.h"
#include "content/public/browser/service_process_host.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "build/build_config.h"
#include "build/buildflag.h"
#include "base/feature_list.h"
#include "chrome/browser/ui/browser_window/public/desktop_browser_window_capabilities.h"
#if BUILDFLAG(IS_WIN)
#include "chrome/browser/about_flags.h"
#include "components/webui/flags/flags_ui_pref_names.h"
#include "components/webui/flags/pref_service_flags_storage.h"
#endif
#include "content/public/browser/host_zoom_map.h"
#include "chrome/browser/ui/zoom/chrome_zoom_level_prefs.h"
#include "components/zoom/zoom_controller.h"
#include "components/zoom/page_zoom.h"
#include "ui/views/focus/focus_manager.h"
#include "content/public/common/result_codes.h"
#include "third_party/blink/public/common/page/page_zoom.h"
#include "blanc/browser/sync/favorite_helpers.h"
#include "blanc/buildflags.h"
#include "blanc/common/packaged_build.h"
#include "blanc/common/release_version.h"
#if BUILDFLAG(BLANC_LINUX_PACKAGED)
#include "chrome/browser/buildflags.h"
#include "chrome/browser/lifetime/application_lifetime_desktop.h"
#include "chrome/browser/upgrade_detector/build_state.h"
#include "chrome/browser/upgrade_detector/build_state_observer.h"
#include "chrome/browser/upgrade_detector/upgrade_detector.h"
#include "chrome/browser/upgrade_detector/upgrade_observer.h"
static_assert(BUILDFLAG(ENABLE_UPDATE_NOTIFICATIONS));
#endif
#include "blanc/common/mac_packaged.h"
#include "blanc/common/test_launch.h"
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
#include "components/renderer_context_menu/context_menu_delegate.h"
#include "components/renderer_context_menu/render_view_context_menu_base.h"
#include "ui/compositor/canvas_painter.h"
#include "ui/compositor/transform_recorder.h"
#include "ui/views/paint_info.h"
#endif
#if BUILDFLAG(IS_MAC)
#if BUILDFLAG(BLANC_MAC_PACKAGED)
#include "blanc/browser/mac/beta_updater.h"
#endif
#endif
#include "blanc/island_resources/island_resources.h"
#include "blanc/browser/ui/browser_api/navigation.h"
#include "blanc/browser/ui/browser_api/bang_icons.h"
#include "blanc/browser/ui/browser_api/bangs.h"
#include "blanc/browser/ui/browser_api/http_auth.h"
#include "blanc/browser/ui/island_permission_prompt.h"
#include "blanc/browser/ui/browser_api/page_handoff.h"
#include "blanc/browser/ui/browser_api/appearance.h"
#include "blanc/browser/ui/ui_language.h"
#include "blanc/browser/ui/browser_api/search.h"
#include "blanc/browser/ui/browser_api/search_choice.h"
#include "blanc/browser/ui/browser_api/search_default.h"
#include "blanc/browser/ui/modules/custom_template.h"
#include "chrome/browser/search_engines/template_url_service_factory.h"
#include "chrome/common/pref_names.h"
#include "components/search_engines/template_url.h"
#include "components/search_engines/template_url_data.h"
#include "components/search_engines/template_url_service.h"
#include "blanc/common/browser_api/browser_api_factory_base.h"
#include "services/network/public/mojom/web_sandbox_flags.mojom.h"
#include "blanc/browser/ui/blanc_tab_name_rules.h"
#include "blanc/browser/ui/player_handoff.h"
#include "blanc/browser/ui/player_install.h"
#include "blanc/browser/ui/player_install_platform.h"
#include "blanc/browser/ui/player_handoff_rules.h"
#include "blanc/browser/ui/spaces_across_profiles.h"
#include "blanc/browser/ui/blanc_quiet_probe.h"
#include "blanc/browser/ui/blanc_quiet_strings.h"
#include "blanc/browser/ui/blanc_quiet_media.h"
#include "blanc/browser/ui/blanc_quiet_schedule.h"
#include "chrome/browser/ui/actions/chrome_action_id.h"
#include "chrome/browser/ui/browser_actions.h"
#include "ui/actions/actions.h"
#include "chrome/browser/browser_process.h"
#include "chrome/browser/file_select_helper.h"
#include "chrome/browser/net/secure_dns_config.h"
#include "chrome/browser/net/stub_resolver_config_reader.h"
#include "chrome/browser/net/system_network_context_manager.h"
#include "base/timer/timer.h"
#include "base/power_monitor/power_monitor.h"
#include "base/power_monitor/power_observer.h"
#include "ui/base/models/simple_combobox_model.h"
#include "ui/views/controls/combobox/combobox.h"
#include "ui/views/layout/animating_layout_manager.h"
#include "ui/views/layout/box_layout.h"
#include "ui/views/accessibility/view_accessibility.h"
#include "net/base/network_change_notifier.h"
#include "components/permissions/permission_request_manager.h"
#include "components/tabs/public/tab_interface.h"
#include "components/performance_manager/public/performance_manager.h"
#include "chrome/browser/performance_manager/policies/discard_eligibility_policy.h"
#include "chrome/browser/performance_manager/policies/cannot_discard_reason.h"
#include "chrome/browser/performance_manager/policies/page_discarding_helper.h"
#include "chrome/browser/resource_coordinator/tab_lifecycle_unit_external.h"
#include "third_party/blink/public/mojom/frame/sudden_termination_disabler_type.mojom.h"
#include "base/task/single_thread_task_runner.h"
#include "ui/views/window/dialog_delegate.h"
#include "chrome/browser/lifetime/application_lifetime.h"
#include "blanc/services/blocker/blocker_available.h"
#include "blanc/services/blocker/blocker_proxy.h"
#include "chrome/browser/ui/profiles/profile_picker.h"
#include "ui/base/metadata/metadata_header_macros.h"
#include "ui/base/metadata/metadata_impl_macros.h"
#include "ui/views/controls/label.h"
#include "ui/views/border.h"
#include "base/barrier_callback.h"
#include "chrome/browser/extensions/extension_uninstall_dialog.h"
#include "chrome/browser/extensions/extension_util.h"
#include "chrome/browser/ui/extensions/extension_enable_flow.h"
#include "chrome/browser/ui/extensions/extension_enable_flow_delegate.h"
#include "chrome/browser/ui/extensions/reload_page_dialog_controller.h"
#include "ui/base/interaction/element_tracker.h"
#include "ui/views/interaction/element_tracker_views.h"
#include "blanc/browser/ui/island_extension_attention.h"
#include "extensions/browser/disable_reason.h"
#include "extensions/browser/extension_registrar.h"
#include "extensions/browser/extension_system.h"
#include "extensions/browser/extension_util.h"
#include "extensions/browser/icon_util.h"
#include "extensions/browser/image_loader.h"
#include "extensions/browser/management_policy.h"
#include "extensions/browser/permissions/site_permissions_helper.h"
#include "extensions/browser/permissions_manager.h"
#include "extensions/common/api/extension_action/action_info.h"
#include "extensions/common/manifest_handlers/description_info.h"
#include "extensions/common/manifest_handlers/icons_handler.h"
#include "extensions/common/permissions/permission_message.h"
#include "extensions/common/permissions/permissions_data.h"
// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "chrome/browser/themes/theme_service.h"
#include "chrome/browser/themes/theme_service_factory.h"
#include "chrome/browser/themes/theme_properties.h"
#include "chrome/browser/themes/custom_theme_supplier.h"
#include "chrome/grit/theme_resources.h"
#include "ui/base/theme_provider.h"
#include "ui/base/clipboard/scoped_clipboard_writer.h"
#include "chrome/browser/sessions/session_restore.h"
#include "chrome/browser/sessions/exit_type_service.h"
#include "chrome/browser/sessions/session_service_factory.h"
#include "chrome/browser/sessions/session_service.h"
#include "components/sessions/core/session_types.h"
#include "chrome/browser/sessions/exit_type_service.h"
#include "chrome/browser/ui/views/session_crashed_bubble_view.h"
#include "ui/views/bubble/bubble_dialog_delegate_view.h"
#include "ui/views/controls/button/image_button.h"
#include "ui/views/controls/button/label_button.h"
#include "ui/views/controls/button/md_text_button.h"
#include "ui/events/event.h"
#include "ui/events/base_event_utils.h"
#include "blanc/browser/ui/blanc_prototype_ui.h"
#include "blanc/browser/ui/blanc_webstore_promotion.h"
#include "blanc/browser/ui/blanc_extensions_branding.h"
#include "chrome/common/chrome_isolated_world_ids.h"

#include "chrome/browser/ui/tabs/split_tab_metrics.h"
#include "components/split_tabs/split_tab_visual_data.h"
#include "components/tabs/public/split_tab_data.h"
#include "chrome/browser/ui/views/frame/multi_contents_view.h"
#include "ui/views/layout/proposed_layout.h"
#include <array>
#include <vector>
#include <cmath>
#include <algorithm>
#include <numeric>
#include <atomic>
#include <cstddef>
#include <iterator>
#include <memory>
#include <limits>
#include <cstdint>
#include <map>
#include <functional>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include "base/base64.h"
#include "ui/shell_dialogs/select_file_dialog.h"
#include "ui/shell_dialogs/select_file_policy.h"
#include "ui/shell_dialogs/selected_file_info.h"
#include "base/base64url.h"
#include "base/base_paths.h"
#include "base/containers/span.h"
#include "base/files/file_path.h"
#include "blanc/browser/ui/browser_api/first_launch_import.h"
#if BUILDFLAG(IS_LINUX)
#include "base/environment.h"
#endif
#if BUILDFLAG(IS_WIN)
#include "base/base_paths_win.h"
#endif
#if BUILDFLAG(IS_MAC)
#include "base/base_paths_mac.h"
#endif
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
#include "base/process/process_handle.h"
#include "base/process/process_iterator.h"
#endif
#include "base/files/file.h"
#include "base/files/file_enumerator.h"
#include "base/path_service.h"
#include "crypto/hash.h"
#include "base/strings/escape.h"
#include "content/public/browser/storage_partition.h"
#include "services/network/public/mojom/network_context.mojom.h"
#include "services/network/public/cpp/simple_url_loader.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/shared_url_loader_factory.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "base/command_line.h"
#include "base/files/file_util.h"
#include "base/files/important_file_writer.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/task/sequenced_task_runner.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/callback_list.h"
#include "base/functional/callback_helpers.h"
#include "base/i18n/case_conversion.h"
#include "base/location.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/rand_util.h"
#include "base/system/sys_info.h"
#include "base/json/string_escape.h"
#include "base/memory/ref_counted_memory.h"
#include "third_party/skia/include/core/SkBitmap.h"
#include "third_party/skia/include/core/SkCanvas.h"
#include "skia/ext/image_operations.h"
#include "ui/gfx/codec/png_codec.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/supports_user_data.h"
#include "base/task/cancelable_task_tracker.h"
#include "base/barrier_callback.h"
#include "chrome/browser/favicon/favicon_service_factory.h"
#include "components/favicon/core/favicon_service.h"
#include "base/task/task_traits.h"
#include "base/task/thread_pool.h"
#include "base/task/bind_post_task.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "base/power_monitor/power_monitor.h"
#include "base/power_monitor/power_observer.h"
#include "base/scoped_multi_source_observation.h"
#include "base/scoped_observation.h"
#include "ui/views/view_observer.h"
#include "base/strings/stringprintf.h"
#include "base/values.h"
#include "third_party/blink/public/common/renderer_preferences/renderer_preferences.h"
#include "base/strings/string_split.h"
#include "chrome/browser/ui/webui/settings/settings_page_ui_handler.h"
#include "chrome/common/webui_url_constants.h"
#include "chrome/browser/platform_util.h"
#include "chrome/common/chrome_paths.h"
#include "chrome/browser/profiles/profile.h"
#include "chrome/browser/content_settings/host_content_settings_map_factory.h"
#include "components/content_settings/core/browser/host_content_settings_map.h"
#include "components/content_settings/core/common/content_settings.h"
#include "components/content_settings/core/common/content_settings_types.mojom.h"
#include "chrome/browser/profiles/profile_avatar_icon_util.h"
#include "chrome/browser/profiles/profile_manager.h"
#include "chrome/browser/profiles/profile_attributes_entry.h"
#include "chrome/browser/profiles/profile_attributes_storage.h"
#include "chrome/browser/profiles/delete_profile_helper.h"
#include "chrome/browser/profiles/nuke_profile_directory_utils.h"
#include "chrome/browser/profiles/profile_metrics.h"
#include "chrome/browser/profiles/profile_manager_observer.h"
#include "chrome/browser/profiles/profile_observer.h"
#include "chrome/browser/profiles/profile_window.h"
#include "chrome/browser/shell_integration.h"
#include "chrome/browser/sessions/tab_restore_service_factory.h"
#include "blanc/common/held_page.h"
#include "blanc/common/host_platform.h"
#include "blanc/common/local_file_gate.h"
#include "net/base/network_change_notifier.h"
#include "chrome/browser/media/webrtc/media_capture_devices_dispatcher.h"
#include "chrome/browser/media/webrtc/media_stream_capture_indicator.h"
#include "chrome/browser/ui/browser_live_tab_context.h"
#include "chrome/browser/ui/browser_tabrestore.h"
#include "chrome/browser/ui/browser_window/public/create_browser_window.h"
#include "components/web_modal/web_contents_modal_dialog_manager.h"
#include "content/public/browser/download_manager.h"
#include "components/sessions/core/tab_restore_service.h"
#include "components/prefs/pref_service.h"
#include "components/prefs/pref_change_registrar.h"
#include "components/sessions/core/live_tab.h"
#include "components/sessions/core/serialized_navigation_entry.h"
#include "chrome/browser/bookmarks/bookmark_html_writer.h"
#include "chrome/browser/bookmarks/bookmark_model_factory.h"
#include "chrome/browser/history/history_service_factory.h"
#include "chrome/browser/history/top_sites_factory.h"
#include "chrome/browser/ui/browser_window/public/global_browser_collection.h"
#include "components/bookmarks/browser/base_bookmark_model_observer.h"
#include "components/bookmarks/browser/bookmark_client.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"
#include "components/bookmarks/browser/bookmark_utils.h"
#include "components/bookmarks/browser/url_and_title.h"
#include "components/bookmarks/common/bookmark_metrics.h"
#include "components/bookmarks/common/bookmark_pref_names.h"
#include "components/history/core/browser/history_service.h"
#include "components/history/core/browser/history_service_observer.h"
#include "components/history/core/browser/history_types.h"
#include "components/history/core/browser/top_sites.h"
#include "components/history/core/browser/top_sites_observer.h"
#include "components/permissions/permission_request.h"
#include "components/permissions/request_type.h"
#include "url/origin.h"
#include "components/download/public/common/download_item.h"
#include "components/download/public/common/download_source.h"
#include "components/download/public/common/download_url_parameters.h"
#include "content/public/browser/download_item_utils.h"
#include "content/public/browser/download_manager.h"
#include "ui/base/models/tree_node_iterator.h"
#include "components/keyed_service/core/service_access_type.h"
#include "components/input/native_web_keyboard_event.h"
#include "content/public/browser/devtools_agent_host.h"
#include "content/public/browser/favicon_status.h"
#include "content/public/browser/navigation_entry.h"
#include "content/public/browser/ssl_status.h"
#include "chrome/browser/ssl/stateful_ssl_host_state_delegate_factory.h"
#include "components/security_interstitials/content/stateful_ssl_host_state_delegate.h"
#include "net/base/net_errors.h"
#include "net/cert/cert_status_flags.h"
#include "content/public/browser/file_select_listener.h"
#include "content/public/browser/web_contents_delegate.h"
#include "third_party/icu/source/common/unicode/ustring.h"
#include "third_party/blink/public/mojom/frame/find_in_page.mojom.h"
#include "ui/views/controls/webview/unhandled_keyboard_event_handler.h"
#include "chrome/browser/ui/browser_tabstrip.h"
#include "chrome/browser/ui/browser_commands.h"
#if BUILDFLAG(IS_MAC)
#include "base/apple/bundle_locations.h"
#endif
#include "base/no_destructor.h"
#include "base/process/launch.h"
#include "base/scoped_multi_source_observation.h"
#include "blanc/services/blocker/bundle_hash.h"
#include "components/crash/core/app/crashpad.h"
#include "components/version_info/version_info.h"
#include "content/public/browser/browser_child_process_observer.h"
#include "content/public/browser/child_process_data.h"
#include "content/public/browser/child_process_termination_info.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/render_process_host_creation_observer.h"
#include "content/public/browser/render_process_host_observer.h"
#include "content/public/common/process_type.h"
#include "net/dns/public/secure_dns_mode.h"
#include "net/base/load_flags.h"
#include "services/network/public/mojom/url_response_head.mojom.h"
#include "chrome/browser/ui/chrome_pages.h"
#include "chrome/browser/ui/color/chrome_color_id.h"
#include "chrome/browser/ui/browser_window/public/browser_window_interface_iterator.h"
#include "chrome/browser/ui/read_anything/read_anything_entry_point_controller.h"
#include "chrome/browser/ui/navigator/browser_navigator.h"
#include "chrome/browser/ui/navigator/browser_navigator_params.h"
#include "chrome/app/chrome_command_ids.h"
#include "ui/base/models/list_selection_model.h"
#include "chrome/browser/ui/exclusive_access/exclusive_access_manager.h"
#include "chrome/browser/ui/exclusive_access/fullscreen_controller.h"
#include "chrome/browser/ui/browser_window/public/browser_window_interface.h"
#include "components/tabs/public/tab_group.h"
#include "chrome/browser/ui/tabs/tab_group_model.h"
#include "chrome/browser/ui/tabs/tab_strip_model.h"
#include "chrome/browser/ui/tabs/tab_strip_model_observer.h"
#include "chrome/browser/ui/thumbnails/thumbnail_image.h"
#include "chrome/browser/ui/thumbnails/thumbnail_tab_helper.h"
#include "components/tab_groups/tab_group_color.h"
#include "components/tab_groups/tab_group_id.h"
#include "components/tab_groups/tab_group_visual_data.h"
#include "chrome/browser/ui/toolbar/toolbar_actions_model.h"
#include "chrome/browser/ui/views/frame/browser_view.h"
#include "chrome/browser/ui/views/infobars/infobar_container_view.h"
#include "chrome/browser/ui/views/infobars/infobar_view.h"
#include "chrome/browser/ui/views/frame/toolbar_button_provider.h"
#include "chrome/browser/ui/toolbar/app_menu_model.h"
#include "chrome/browser/ui/views/toolbar/app_menu.h"
#include "chrome/browser/ui/views/toolbar/app_menu_control.h"
#include "chrome/browser/ui/views/toolbar/toolbar_view.h"
#include "chrome/browser/ui/views/extensions/extensions_toolbar_button.h"
#include "chrome/browser/ui/views/extensions/extensions_toolbar_desktop.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/views/view_targeter.h"
#include "ui/views/view_targeter_delegate.h"
#include "ui/gfx/range/range.h"
#include "components/sessions/content/session_tab_helper.h"
#include "components/sessions/content/content_live_tab.h"
#include "components/viz/common/frame_sinks/copy_output_result.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/navigation_controller.h"
#include "content/public/browser/navigation_handle.h"
#include "content/public/browser/navigation_throttle.h"
#include "content/public/browser/navigation_throttle_registry.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/render_process_host.h"
#include "content/public/browser/child_process_security_policy.h"
#include "content/public/browser/restore_type.h"
#include "content/public/browser/weak_document_ptr.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_observer.h"
#include "content/public/browser/render_widget_host_view.h"
#include "content/public/browser/render_widget_host.h"
#include "content/public/browser/render_widget_host_observer.h"
#include "third_party/blink/public/common/input/web_input_event.h"
#include "ui/views/widget/widget.h"
#include "ui/views/widget/widget_observer.h"
#include "ui/views/window/non_client_view.h"
#if defined(USE_AURA)
#include "ui/aura/window.h"
#endif
#include "third_party/skia/include/core/SkColorSpace.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_data_source.h"
#include "content/public/browser/web_ui_message_handler.h"
#include "services/network/public/mojom/content_security_policy.mojom.h"
#include "ui/base/page_transition_types.h"
#include "ui/base/webui/web_ui_util.h"
#include "ui/color/color_id.h"
#include "ui/color/color_provider.h"
#include "ui/color/color_provider_key.h"
#include "ui/color/color_provider_manager.h"
#include "ui/color/system_theme.h"
#include "ui/native_theme/native_theme.h"
#include "ui/gfx/image/image.h"
#include "ui/gfx/image/image_skia_operations.h"
#include "ui/gfx/color_utils.h"
#include "ui/base/models/image_model.h"
#include "skia/ext/image_operations.h"
#include "ui/gfx/image/image_skia.h"
#include "ui/gfx/image/image_skia_rep.h"
#include "ui/gfx/image/image_skia_source.h"
#include "chrome/browser/ui/toolbar/toolbar_action_view_model.h"
#include "chrome/grit/branded_strings.h"
#include "chrome/browser/extensions/extension_context_menu_model.h"
#include "extensions/browser/extension_registry.h"
#include "ui/views/controls/menu/menu_model_adapter.h"
#include "ui/views/controls/menu/menu_runner.h"
#include "ui/views/view_tracker.h"
#include "chrome/browser/ui/views/toolbar/pinned_toolbar_actions.h"
#include "ui/gfx/geometry/rounded_corners_f.h"
#include "chrome/browser/password_manager/chrome_password_manager_client.h"
#include "chrome/browser/ui/autofill/chrome_autofill_client.h"
#include "content/public/common/url_constants.h"
#include "blanc/common/menu_strings.h"
#include "blanc/common/settings_strings.h"
#include "blanc/common/visual_theme.h"
#include "blanc/browser/ui/color/blanc_color_mixer.h"
#include "blanc/browser/sync/desktop_sync_service.h"
#include "blanc/browser/sync/desktop_sync_settings.h"
#include "content/public/browser/context_menu_params.h"
#include "third_party/blink/public/common/context_menu_data/edit_flags.h"
#include "ui/base/accelerators/accelerator.h"
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
#include "ui/base/accelerators/menu_label_accelerator_util.h"
#endif
#include "ui/base/clipboard/clipboard.h"
#include "ui/menus/simple_menu_model.h"
#include "ui/views/controls/menu/menu_item_view.h"
#include "ui/display/screen.h"
#include "ui/gfx/animation/animation.h"
#include "ui/gfx/geometry/transform.h"
#include "blanc/browser/ui/island_autohide.h"
#include "blanc/browser/ui/island_proximity.h"
#include "blanc/private/private_tabs.h"
#if BUILDFLAG(IS_MAC)
#include "chrome/browser/webauthn/chrome_web_authentication_delegate.h"
#endif
#include "build/build_config.h"
#include "components/page_load_metrics/browser/page_load_metrics_observer.h"
#include "components/page_load_metrics/browser/page_load_tracker.h"
#include "third_party/blink/public/common/use_counter/use_counter_feature.h"
#include "third_party/blink/public/mojom/use_counter/metrics/web_feature.mojom.h"
#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
#include "blanc/browser/ui/tab_switch_keys.h"
#include "blanc/browser/ui/blanc_shortcuts.h"
#endif
#if BUILDFLAG(IS_MAC)
#include "base/mac/mac_util.h"
#include "content/public/browser/page.h"
#include "ui/gfx/geometry/rect_conversions.h"
#include "ui/views/background.h"
#include "ui/views/widget/widget_delegate.h"
#include "blanc/browser/ui/app_menus_mac.h"
#include "blanc/browser/ui/island_glass_mac.h"
#include "blanc/browser/ui/window_buttons_mac.h"
#endif
#if BUILDFLAG(IS_LINUX)
#include "chrome/common/process_singleton_lock_posix.h"
#include "net/base/network_interfaces.h"
#include "blanc/browser/ui/tab_switch_keys_aura.h"
#include "blanc/browser/ui/window_buttons_linux.h"
#include "ui/compositor/compositor.h"
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
#include "ui/views/controls/menu/submenu_view.h"
#endif
#endif
#if BUILDFLAG(IS_WIN)
// Settings → About's trust receipt reads chrome.exe's Authenticode publisher.
#include <windows.h>
#include <softpub.h>
#include <wincrypt.h>
#include <wintrust.h>
#pragma comment(lib, "crypt32.lib")
#pragma comment(lib, "wintrust.lib")
#include "base/path_service.h"
#include "base/strings/utf_string_conversions.h"
#endif
#include "ui/base/resource/resource_bundle.h"
#include "ui/views/controls/webview/webview.h"
#include "url/gurl.h"

// custom_template.cc is shared with desktop Sync via :search_validation.
#include "modules/selected_custom.cc"
#include "modules/selected_shipping.cc"
#include "modules/selected_shipping_browser.cc"
#include "components/prefs/scoped_user_pref_update.h"
#include "chrome/browser/ui/waap/window_creation.h"

// Chromium 161 dropped the global WindowOpenDisposition alias.
using WindowOpenDisposition = ui::mojom::WindowOpenDisposition;

namespace blanc_prototype {
// The Island's own header height, before auto-hide moves the page over it.
int BaseHeaderHeight(views::View* parent);
// The window's Island view: in the browser view, or (native Liquid Glass on
// macOS) in its own see-through window over it. Never search for it by id.
views::View* IslandViewIn(const views::View* parent);
// The Island's place among `parent`'s children for stacking: its index
// there, or above them all from its own window over the browser window.
int IslandStackIndex(const views::View* parent, const views::View* island);
// Whether a click at `screen` reaches the Island, as the window holding it
// decides (views' targeting in the browser window, or the glass window's).
bool IslandTakesClick(views::View* parent, views::View* island, const gfx::Point& screen);
// The Island band continues a Start Page's wallpaper (owner, 2026-11-13):
// the band's height and the vertical-tab rail's width the page lays its
// wallpaper out under (both 0 when the band does not continue it), and the
// window's Island host paints the band from `spec` (cleared when null).
void IslandBackdrop(content::WebContents* tab, const base::DictValue* spec, int* band, int* rail);
namespace {

// Chromium 161 CHECKs, when a normal window is shown, that its creation
// source was recorded (InitialWebUIWindowMetricsManager). Every window Blanc
// opens itself goes through here. The source only feeds a histogram Blanc
// never uploads.
BrowserWindowInterface* CreateBlancWindow(
    BrowserWindowCreateParams params,
    waap::NewWindowCreationSource source = waap::NewWindowCreationSource::kNewEmptyWindow) {
  return waap::CreateBrowserWindowAndRecordCreationSource(std::move(params), source);
}

// Chromium 161's selection change carries tab states, not WebContents.
content::WebContents* SelectionContents(const tabs::TabStripModelSelectionState& state) {
  tabs::TabInterface* tab = state.active_tab();
  return tab ? tab->GetContents() : nullptr;
}

// Chromium 161 returns a RestoreResult; the closed-tab code works with the
// restored tabs, or nothing when the entry wasn't restored.
std::optional<std::vector<sessions::LiveTab*>> RestoreEntry(
    sessions::TabRestoreService* service, sessions::LiveTabContext* context, SessionID id,
    WindowOpenDisposition disposition = WindowOpenDisposition::kNewForegroundTab) {
  auto result = service->RestoreEntryById(context, id, disposition);
  if (result.status != sessions::TabRestoreService::RestoreResult::Status::kRestored) return std::nullopt;
  std::vector<sessions::LiveTab*> tabs;
  for (const auto& tab : result.restored_tabs) tabs.push_back(tab.get());
  return tabs;
}

// Chromium 160 names why a session file is rewritten, only for a histogram
// Blanc never uploads. Blanc rewrites it after moving windows and tabs
// outside Chromium's tracking, the nearest of which is a web app reparent.
constexpr auto kBlancSessionReset =
    SessionServiceBase::ResetReason::kWebAppReparenting;

base::Value SiteLinkRoute(BrowserWindowInterface* browser, content::WebContents* page);
void ObserveLinkRouteProfiles();
// Spaces across profiles: the Local State mirror (spaces_across_profiles.inc).
void StartSpacesMirror();
constexpr char kSpacesMetaPref[] = "blanc.spaces.meta";
// The remembered Glance card: device-wide, never synced (F34).
constexpr char kGlanceFramePref[] = "blanc.glance.frame";
// The Start Page a regular window commits: plain, the welcome tour's replay
// (F36), or the preview's Version & security notice. Never any other query.
// The hold window's active tab: blank, and how tests tell it from a page.
constexpr char kHoldAnchorUrl[] = "about:blank#blanc-hold";
constexpr char kWelcomeTourUrl[] = "chrome://blanc-prototype/pages/newtab.html?tour=1";
constexpr char kPreviewNoticeUrl[] = "chrome://blanc-prototype/pages/newtab.html?preview=1";
bool IsRegularStartPage(const GURL& url) {
  return url == GURL("chrome://blanc-prototype/pages/newtab.html") || url == GURL(kWelcomeTourUrl) ||
         url == GURL(kPreviewNoticeUrl);
}
// Start Pages whose wallpaper the Island's band continues. A private one
// shows only built-in artwork, never the person's photo.
bool IsBandStartPage(const GURL& url) {
  return IsRegularStartPage(url) || url == GURL("chrome://blanc-prototype/pages/newtab.html?private=1");
}
void TelemetryNotePage(content::WebContents* tab);
// Every sandbox flag Chromium defines (bits 0-18).
constexpr uint32_t kKnownSandboxFlags = (1u << 19) - 1;
uint32_t ActiveSandboxFlags(content::RenderFrameHost* frame) {
  uint32_t flags = 0;
  for (uint32_t bit = 1; bit & kKnownSandboxFlags; bit <<= 1)
    if (frame->IsSandboxed(static_cast<network::mojom::WebSandboxFlags>(bit))) flags |= bit;
  return flags;
}

// Shipping's islandHoverOpen (F1): off by default.
constexpr char kIslandHoverOpenPref[] = "blanc.island.hover_open";
// The closed Island grows as the pointer approaches (registered by patch
// 0150, on by default). host.js proximityAwake reads it.
constexpr char kIslandApproachSwellPref[] = "blanc.island.approach_swell";
// Shipping's islandSiteColors and searchPriorityResults (patch 0023).
constexpr char kIslandSiteColorsPref[] = "blanc.island.site_colors";
#if BUILDFLAG(IS_MAC)
// On by default again after beta.24 (owner, December 17, 2026, once the
// fixes held in their dev build); it was on in beta.21 and beta.22 and off in
// beta.23 and beta.24. It applies only on macOS 26 or later, and
// --disable-features=BlancMacLiquidGlass turns it off.
BASE_FEATURE(kBlancMacLiquidGlass, base::FEATURE_ENABLED_BY_DEFAULT);
#endif
// Match site colors from the page's styles rather than its pixels. Copying
// the page's surface makes Viz on Windows draw that frame without
// DirectComposition overlays, and Intel graphics flash white on it (#1842;
// turning Match site colors off stopped it), so Windows never copies the page.
BASE_FEATURE(kBlancIslandTintFromStyles,
#if BUILDFLAG(IS_WIN)
             base::FEATURE_ENABLED_BY_DEFAULT
#else
             base::FEATURE_DISABLED_BY_DEFAULT
#endif
);
// Run in an isolated world: the color drawn at the top of the page, from the
// elements at nine points along its first row (paint order, translucent
// backgrounds blended, the root's background as the canvas). A point over an
// image, video, frame, SVG or background image is unknown; '' when fewer
// than three points agree, which keeps the tint the Island already shows.
constexpr char16_t kIslandTintProbe[] = uR"BLANC((() => {
  const ctx = globalThis.__blancTintCtx ||= new OffscreenCanvas(1, 1).getContext('2d', {willReadFrequently: true});
  const rgba = (c) => {
    if (!c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') return [0, 0, 0, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, base) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + base[i] * (1 - a)).concat(1);
  };
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const root = document.documentElement, body = document.body;
  if (!root) return '';
  const rootStyle = getComputedStyle(root);
  const scheme = rootStyle.colorScheme && rootStyle.colorScheme !== 'normal' ? rootStyle.colorScheme :
      (document.querySelector('meta[name="color-scheme"]')?.content || '');
  const dark = /\bdark\b/.test(scheme) &&
      (!/\blight\b/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches);
  // A background's color at the row read, or null when that can't be told
  // (a picture, or a gradient whose color there isn't known). Gradients over
  // an opaque color read as that color: headers and banners put soft gradients
  // over their own color (Best Buy, blanc.day). A single top-to-bottom linear
  // gradient whose top edge is the row read shows its first color there
  // (NBC News); `top` is that edge's position, when the caller knows it.
  const background = (s, top) => {
    const c = rgba(s.backgroundColor), image = s.backgroundImage;
    if (image === 'none') return c;
    const gradients = /gradient\(/.test(image) &&
        !/url\(|image-set\(|image\(|element\(|paint\(|cross-fade\(/.test(image);
    if (!gradients) return null;
    if (c[3] >= 0.999) return c;
    const first = /^linear-gradient\((?:(?:to bottom|180deg),\s*)?(rgba?\([^)]*\))/.exec(image);
    if (c[3] === 0 && first && image.split('gradient(').length === 2 &&
        top <= 1 && top > -1) return rgba(first[1]);
    return null;
  };
  // The root's background (or the body's, when the root has none) paints the
  // whole canvas; translucent, it blends over the browser's own background.
  let canvas = dark ? [18, 18, 18, 1] : [255, 255, 255, 1];
  let canvasImage = false;
  let propagated = null;
  for (const el of [root, body]) {
    if (!el) continue;
    const s = getComputedStyle(el), c = rgba(s.backgroundColor);
    if (c[3] > 0 || s.backgroundImage !== 'none') {
      const drawn = background(s, el.getBoundingClientRect().top);
      canvas = drawn ? over(drawn, canvas) : c[3] > 0 ? over(c, canvas) : canvas;
      canvasImage = !drawn;
      propagated = el;
      break;
    }
  }
  const unknown = new Set(['IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'EMBED', 'OBJECT', 'PICTURE']);
  // An element is drawn at its own opacity times every ancestor's.
  const opacities = new Map();
  const opacity = (el) => {
    if (!el) return 1;
    if (opacities.has(el)) return opacities.get(el);
    const parent = el.parentElement || el.getRootNode().host || null;
    const value = (parseFloat(getComputedStyle(el).opacity) || 0) * opacity(parent);
    opacities.set(el, value);
    return value;
  };
  // A positioned ::before or ::after over the point (often a page's header
  // bar) paints above its element's own background; hit testing never
  // returns it. Top first; 'unknown' when one is drawn with an image.
  const pseudos = (el, x) => {
    const found = [];
    for (const which of ['::after', '::before']) {
      const p = getComputedStyle(el, which);
      if (p.content === 'none' || p.display === 'none' || p.visibility === 'hidden') continue;
      if (p.position !== 'fixed' && p.position !== 'absolute') continue;
      if (parseFloat(p.zIndex) < 0) continue;
      // One that draws nothing, or is scaled to nothing (a hover underline
      // waiting to grow, NBC News), can't color the point wherever it is moved.
      const drawn = background(p);
      if (drawn && drawn[3] === 0) continue;
      if (p.transform !== 'none' || p.translate !== 'none') {
        const m = /^matrix\(([^)]+)\)$/.exec(p.transform);
        const [a, b, c, d] = m ? m[1].split(',').map(Number) : [1, 0, 0, 1];
        if ((a === 0 && b === 0) || (c === 0 && d === 0)) continue;
        return 'unknown';
      }
      let left = parseFloat(p.left), top = parseFloat(p.top);
      const width = parseFloat(p.width), height = parseFloat(p.height);
      if (![left, top, width, height].every(Number.isFinite)) continue;
      if (p.position === 'absolute') {
        if (getComputedStyle(el).position === 'static') continue;
        const r = el.getBoundingClientRect();
        left += r.left + el.clientLeft;
        top += r.top + el.clientTop;
      }
      if (x < left || x >= left + width || top > 1 || top + height <= 1) continue;
      if (!drawn) return 'unknown';
      drawn[3] *= (parseFloat(p.opacity) || 0) * opacity(el);
      found.push(drawn);
    }
    return found;
  };
  const at = (x) => {
    const layers = [];
    const visit = (scope, depth) => {
      for (const el of scope.elementsFromPoint(x, 1)) {
        if (scope !== document && el.getRootNode() !== scope) continue;
        if (el.shadowRoot && depth < 4) {
          const inner = visit(el.shadowRoot, depth + 1);
          if (inner !== 'more') return inner;
        }
        const over = pseudos(el, x);
        if (over === 'unknown') return 'unknown';
        for (const c of over) {
          if (c[3] > 0) layers.push(c);
          if (c[3] >= 0.999) return 'opaque';
        }
        const s = getComputedStyle(el);
        // A top border deeper than the row read, across at least half the
        // page, paints over the element's own background there (Stack
        // Overflow's orange stripe); narrow ones are links' accents (USA Today).
        const r = el.getBoundingClientRect();
        const border = parseFloat(s.borderTopWidth) || 0;
        if (s.borderTopStyle !== 'none' && s.borderTopStyle !== 'hidden' &&
            r.width >= innerWidth / 2 && r.top <= 1 && 1 < r.top + border) {
          if (s.borderImageSource !== 'none') return 'unknown';
          const b = rgba(s.borderTopColor);
          b[3] *= opacity(el);
          if (b[3] > 0) layers.push(b);
          if (b[3] >= 0.999) return 'opaque';
        }
        if (el === root || el === propagated) return 'canvas';
        if (unknown.has(el.tagName) || el instanceof SVGElement) return 'unknown';
        const c = background(s, r.top);
        if (!c) return 'unknown';
        c[3] *= opacity(el);
        if (c[3] > 0) layers.push(c);
        if (c[3] >= 0.999) return 'opaque';
      }
      return scope === document ? 'canvas' : 'more';
    };
    const end = visit(document, 0);
    if (end === 'unknown' || (end === 'canvas' && canvasImage)) return null;
    let color = end === 'opaque' ? layers.pop() : canvas;
    for (let i = layers.length - 1; i >= 0; i--) color = over(layers[i], color);
    return hex(color);
  };
  const votes = new Map();
  for (let i = 0; i < 9; i++) {
    const color = at(Math.round((i + 0.5) * innerWidth / 9));
    if (color) votes.set(color, (votes.get(color) || 0) + 1);
  }
  let best = '', count = 0;
  for (const [color, n] of votes) if (n > count) { best = color; count = n; }
  return count >= 3 ? best : '';
})())BLANC";
constexpr char kSearchPriorityResultsPref[] = "blanc.island.search_priority_results";
constexpr char kDefaultFontSizePref[] = "webkit.webprefs.default_font_size";
// Appearance > Font size also scales Blanc's own pages (owner, 2026-11-09), so
// the change shows at once. Medium (16) is 100%; the ends are eased and held
// to a range their layouts survive.
double BlancPagesZoom(const PrefService& prefs) {
  return std::clamp(1.0 + (prefs.GetInteger(kDefaultFontSizePref) - 16) / 16.0 * 0.6, 0.75, 1.3);
}
// Shipping's appIcon (F17; registered by patch 0029).
constexpr char kAppIconPref[] = "blanc.app_icon";
// The catalog is independent of Patron. Retired or corrupt saved identifiers
// fall back before Settings and the Dock read them, as shipping settings does.
// F62: the default page zoom is device-wide (blanc.page_zoom, a percent),
// as shipping keeps it. Every profile's Chromium default follows it (private
// profiles follow their parent's), and a change made in any profile's
// Settings becomes the device's.
constexpr char kDevicePageZoomPref[] = "blanc.page_zoom";
constexpr char kDeviceZoomFollowerKey[] = "blanc.page-zoom.follower";
struct DeviceZoomFollower : base::SupportsUserData::Data {
  base::CallbackListSubscription subscription;
};
int ZoomLevelPercent(double level) {
  return static_cast<int>(std::lround(100 * blink::ZoomLevelToZoomFactor(level)));
}
void ApplyDevicePageZoom(Profile* profile) {
  auto* zoom = profile ? profile->GetZoomLevelPrefs() : nullptr;
  if (!zoom || !g_browser_process->local_state()) return;
  const int percent = g_browser_process->local_state()->GetInteger(kDevicePageZoomPref);
  if (percent < 25 || percent > 500 || ZoomLevelPercent(zoom->GetDefaultZoomLevelPref()) == percent) return;
  zoom->SetDefaultZoomLevelPref(blink::ZoomFactorToZoomLevel(percent / 100.0));
}
void OnProfileDefaultZoomChanged(Profile* profile) {
  auto* local = g_browser_process->local_state();
  if (!local || !profile->GetZoomLevelPrefs()) return;
  const int percent = ZoomLevelPercent(profile->GetZoomLevelPrefs()->GetDefaultZoomLevelPref());
  if (local->GetInteger(kDevicePageZoomPref) == percent) return;
  local->SetInteger(kDevicePageZoomPref, percent);
  if (auto* manager = g_browser_process->profile_manager())
    for (auto* other : manager->GetLoadedProfiles())
      if (other != profile && !other->IsOffTheRecord()) ApplyDevicePageZoom(other);
}
void FollowDevicePageZoom(Profile* profile) {
  profile = profile ? profile->GetOriginalProfile() : nullptr;
  auto* local = g_browser_process->local_state();
  if (!profile || !local || !profile->GetZoomLevelPrefs() || profile->GetUserData(kDeviceZoomFollowerKey)) return;
  // A default chosen before the setting was device-wide becomes the device's.
  const int own = ZoomLevelPercent(profile->GetZoomLevelPrefs()->GetDefaultZoomLevelPref());
  if (local->FindPreference(kDevicePageZoomPref)->IsDefaultValue() && own != 100)
    local->SetInteger(kDevicePageZoomPref, own);
  else ApplyDevicePageZoom(profile);
  auto follower = std::make_unique<DeviceZoomFollower>();
  follower->subscription = profile->GetZoomLevelPrefs()->RegisterDefaultZoomLevelCallback(
      base::BindRepeating(&OnProfileDefaultZoomChanged, base::Unretained(profile)));
  profile->SetUserData(kDeviceZoomFollowerKey, std::move(follower));
}
void NormalizeAppIcon(Profile* profile) {
  auto* prefs = profile->GetOriginalProfile()->GetPrefs();
  const auto& icon = prefs->GetString(kAppIconPref);
  // Preserve the original mark when importing a retired Sunrise color.
  if (icon == "sunrise-gold" || icon == "sunrise-spectrum" || icon == "sunrise-amber") {
    prefs->SetString(kAppIconPref, "sunrise");
    prefs->CommitPendingWrite();
  } else if (icon != "ink" && icon != "blanc-2" && icon != "blanc-2-cream" &&
             icon != "sunrise" && icon != "sunrise-dark") {
    prefs->ClearPref(kAppIconPref); prefs->CommitPendingWrite();
  }
}

// Shipping's islandSize (#1292; registered by patch 0026): the strip a window
// draws, as island-size.js's stripHeightFor. styles.css and host.js draw the
// same table; the split header band stays 30px below it.
constexpr char kVerticalTabsTextSizePref[] = "blanc.vertical_tabs.text_size";
constexpr char kIslandSizePref[] = "blanc.island.size";
int IslandStripHeight(Profile* profile) {
  const std::string& size = profile->GetOriginalProfile()->GetPrefs()->GetString(kIslandSizePref);
  return size == "large" ? 76 : size == "extra-large" ? 84 : 68;
}
// How many tab icons the closed Island shows (registered by patch 0144):
// 0 hides them, 1-8 caps them; renderer.js's DOT_CAP is the most it draws.
constexpr char kIslandTabIndicatorsPref[] = "blanc.island.tab_indicators";
int IslandTabIndicators(Profile* profile) {
  const int count = profile->GetOriginalProfile()->GetPrefs()->GetInteger(kIslandTabIndicatorsPref);
  return count >= 0 && count <= 8 ? count : 8;
}

constexpr char kOwnerKey[] = "blanc-prototype-owner";
constexpr int kIslandViewId = 0x424c;
// Settings (S1.7): chrome://settings in the sheet card, over the Island.
constexpr int kSettingsSheetViewId = 0x424d;
// Electron's Quick Switcher asks for 300 entries; the bridge never returns more.
constexpr int kHistoryLimit = 300;
constexpr size_t kFavoritesLimit = 1000;
// Favicons are small by construction; anything larger is not a favicon.
constexpr int kFaviconMaxSide = 64;

// Chromium's pinned prefix cannot contain native groups. Blanc's grouped
// pins remain in the native group and carry browser-owned metadata; the same
// pin is used by Quiet Tabs, capture, Sync, menus and renderer snapshots.
class ClosedBatchData : public base::SupportsUserData::Data {
 public:
  ClosedBatchData(std::string id, int order, bool active) : id(std::move(id)), order(order), active(active) {}
  std::string id;
  int order;
  bool active;
};
constexpr char kClosedBatchOrderKey[] = "blanc.closed.batch-order.v1";
constexpr char kClosedBatchActiveKey[] = "blanc.closed.batch-active.v1";
class GroupPinData : public base::SupportsUserData::Data {};
bool TabPinned(TabStripModel* model, int index) {
  return model->IsTabPinned(index) || GroupPinned(model->GetWebContentsAt(index));
}
int SetPinnedTab(TabStripModel* model, int index, bool pinned) {
  auto* tab = model->GetWebContentsAt(index);
  if (model->GetTabGroupForTab(index)) {
    SetGroupPinned(tab, pinned);
    return index;
  }
  SetGroupPinned(tab, false);
  return model->SetTabPinned(index, pinned);
}
std::vector<content::WebContents*> PinnedMembers(TabStripModel* model,
                                                const std::vector<int>& indices) {
  std::vector<content::WebContents*> pins;
  for (int index : indices) if (TabPinned(model, index)) pins.push_back(model->GetWebContentsAt(index));
  return pins;
}
void AddToPinnedGroup(TabStripModel* model, const std::vector<int>& indices,
                      const tab_groups::TabGroupId& group) {
  const auto pins = PinnedMembers(model, indices);
  auto ordered = indices;
  std::sort(ordered.begin(), ordered.end());
  model->AddToExistingGroup(ordered, group);
  for (auto* tab : pins) SetGroupPinned(tab, true);
}
tab_groups::TabGroupId NewPinnedGroup(TabStripModel* model, const std::vector<int>& indices) {
  const auto pins = PinnedMembers(model, indices);
  auto ordered = indices;
  std::sort(ordered.begin(), ordered.end());
  const auto group = model->AddToNewGroup(ordered);
  for (auto* tab : pins) SetGroupPinned(tab, true);
  return group;
}
void RemovePinnedGroup(TabStripModel* model, const std::vector<int>& indices) {
  const auto pins = PinnedMembers(model, indices);
  auto ordered = indices;
  std::sort(ordered.begin(), ordered.end());
  model->RemoveFromGroup(ordered);
  for (auto* tab : pins) {
    const int index = model->GetIndexOfWebContents(tab);
    // Keep a split intact. Its two metadata pins continue to represent the
    // same user-visible pin until an explicit pin/unpin operation.
    if (model->GetSplitForTab(index)) continue;
    SetPinnedTab(model, index, true);
  }
}

// Favorites and history are web pages only, as in Electron.
bool IsFavoritable(const GURL& url) {
  return url.SchemeIsHTTPOrHTTPS();
}

// The profile a tab's own actions belong to. A private tab (D1) may sit in an
// ordinary window, so Favorites, Start Page pins and other per-tab actions ask
// the tab, not the window.
Profile* TabProfile(content::WebContents* tab) {
  return Profile::FromBrowserContext(tab->GetBrowserContext());
}

// The regular profile's bookmarks, once loaded. Private windows get none:
// Electron never populates Favorites from private tabs, and Chromium shares
// the regular model with incognito, so the guard lives here, not in the model.
bookmarks::BookmarkModel* LoadedBookmarkModel(Profile* profile) {
  if (!profile || profile->IsOffTheRecord()) return nullptr;
  auto* model = BookmarkModelFactory::GetForBrowserContext(profile);
  return model && model->loaded() ? model : nullptr;
}

// A bounded PNG data URL for a cached favicon, or "" when there is none.
// No network fetch happens here: the image is whatever Chromium already has.
std::string FaviconDataUrl(const gfx::Image& image) {
  if (image.IsEmpty()) return std::string();
  const SkBitmap bitmap = image.AsImageSkia().GetRepresentation(2.0f).GetBitmap();
  if (bitmap.drawsNothing() || bitmap.width() > kFaviconMaxSide ||
      bitmap.height() > kFaviconMaxSide) {
    return std::string();
  }
  // Match shipping icon-square: 32px, aspect-preserving and transparent padded.
  constexpr int kIconSide = 32;
  const double scale = static_cast<double>(kIconSide) /
      std::max(bitmap.width(), bitmap.height());
  const int width = std::max(1, static_cast<int>(std::round(bitmap.width() * scale)));
  const int height = std::max(1, static_cast<int>(std::round(bitmap.height() * scale)));
  const SkBitmap fitted = skia::ImageOperations::Resize(
      bitmap, skia::ImageOperations::RESIZE_BEST, width, height);
  SkBitmap square;
  if (fitted.drawsNothing() || !square.tryAllocN32Pixels(kIconSide, kIconSide))
    return std::string();
  square.eraseColor(SK_ColorTRANSPARENT);
  SkCanvas canvas(square);
  canvas.drawImage(fitted.asImage(), (kIconSide - width) / 2,
                   (kIconSide - height) / 2);
  return webui::GetBitmapDataUrl(square);
}

base::Value NullableString(const std::string& value) {
  return value.empty() ? base::Value() : base::Value(value);
}

// One FavoriteItem (browser-api/contract.json). `folder` is the whole path
// as the Favorites page shows it (F63, `Work › Reading`): below Other
// bookmarks, or under the bookmarks bar's or another permanent folder's
// name (blanc::favorites::ShownFavoriteFolder). A favorite at the top of
// Other bookmarks has none; a path too long to store shows the immediate
// folder's name.
// GetFavicon() returns the cached image and schedules a load when there is
// none yet; BookmarkNodeFaviconChanged then refreshes open start pages.
base::DictValue FavoriteRecord(bookmarks::BookmarkModel* model,
                               const bookmarks::BookmarkNode* node, bool include_favicons) {
  const auto* parent = node->parent();
  const bool in_folder = parent && parent != model->other_node();
  const auto path = blanc::favorites::ShownFavoriteFolder(model, node);
  const std::u16string title = node->GetTitle();
  return base::DictValue()
      .Set("id", base::NumberToString(node->id()))
      .Set("url", node->url().spec())
      .Set("title", title.empty() ? node->url().spec() : base::UTF16ToUTF8(title))
      .Set("favicon", include_favicons ? NullableString(FaviconDataUrl(model->GetFavicon(node)))
                                       : base::Value())
      .Set("addedAt", node->date_added().InMillisecondsFSinceUnixEpoch())
      .Set("folder", !in_folder ? base::Value()
                     : path && !path->empty() ? base::Value(*path)
                     : parent->is_permanent_node() ? base::Value()
                     : base::Value(base::UTF16ToUTF8(parent->GetTitle())));
}

void CollectFavorites(bookmarks::BookmarkModel* model,
                      const bookmarks::BookmarkNode* node,
                      base::ListValue& items, bool include_favicons) {
  for (const bookmarks::BookmarkNode* child : blanc::favorites::ChildNodes(node)) {
    if (items.size() >= kFavoritesLimit) return;
    if (child->is_folder()) {
      CollectFavorites(model, child, items, include_favicons);
    } else if (child->is_url() && IsFavoritable(child->url())) {
      items.Append(FavoriteRecord(model, child, include_favicons));
    }
  }
}

// Every bookmark in the profile, in Chromium's own order (bar, other, mobile;
// folders flattened in place), capped. An unloaded model lists nothing.
base::ListValue ListFavorites(bookmarks::BookmarkModel* model, bool include_favicons = true) {
  base::ListValue items;
  if (model) CollectFavorites(model, model->root_node(), items, include_favicons);
  return items;
}

// Electron's folderKey(): trimmed, case-insensitive. Returns nullopt for a
// name Electron's validFolder() would reject, so the caller writes nothing.
using blanc::favorites::ValidFolderName;
using blanc::favorites::FavoriteFolderKey;
using blanc::favorites::FindOrCreateFolder;
using blanc::favorites::CanEditFavorites;
using blanc::favorites::PermanentRootOf;

// Keep a moved Favorite in its original Chromium storage. Account and local
// bookmark trees are persisted independently; moving between them is not a
// safe implementation of Blanc's folder action.
const bookmarks::BookmarkNode* FavoriteStorageOtherRoot(
    bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* node) {
  if (!node) return model->other_node();
  const auto* root = node;
  while (root->parent() && !root->is_permanent_node()) root = root->parent();
  if (root == model->bookmark_bar_node() || root == model->other_node() ||
      root == model->mobile_node()) return model->other_node();
  if (root == model->account_bookmark_bar_node() ||
      root == model->account_other_node() || root == model->account_mobile_node())
    return model->account_other_node();
  return nullptr;
}

// Shipping toggles URL-keyed Favorites, while Chromium may have several
// distinct bookmarks for the same URL in different folders or storage roots.
// Never guess which copy to delete. Managed-only or ambiguous matches leave
// every node untouched until the user chooses one in the bookmark manager.
std::optional<bool> ToggleFavorite(bookmarks::BookmarkModel* model, const GURL& url,
                                   const std::u16string& title) {
  const auto matches = model->GetNodesByURL(url);
  if (!matches.empty()) {
    if (matches.size() != 1) return std::nullopt;
    const auto* node = model->GetMostRecentlyAddedUserNodeForURL(url);
    if (!node || node != matches.front().get()) return std::nullopt;
    model->Remove(node, bookmarks::metrics::BookmarkEditSource::kUser, FROM_HERE);
    return model->IsBookmarked(url);
  }
  const auto* parent = model->other_node();
  if (!parent || !model->AddNewURL(parent, parent->children().size(),
                    title.empty() ? base::UTF8ToUTF16(url.spec()) : title, url))
    return std::nullopt;
  return true;
}

// `/save [folder]`, mirroring Electron's applySaveFavorite(): add-only; an
// already saved page is a no-op for a bare save and moves for a named folder;
// an invalid folder writes nothing. The folder is a path as typed (F63's
// parseTypedPath: names separated by > or ›), created as needed.
std::optional<bool> SaveFavorite(bookmarks::BookmarkModel* model, const GURL& url,
                                 const std::u16string& title, const std::string& folder) {
  std::optional<blanc::favorites::FolderPath> path;
  if (!folder.empty()) {
    std::u16string typed = base::UTF8ToUTF16(folder);
    std::u16string joined;
    for (const char16_t c : typed) {
      if (c == u'>' || c == u'\u203a') joined += blanc::favorites::kPathSeparator;
      else joined += c;
    }
    path = blanc::favorites::ValidFolderPath(base::UTF16ToUTF8(joined));
    if (!path) return model->IsBookmarked(url);
  }
  if (model->IsBookmarked(url)) {
    // A bare save is add-only and needs no choice among existing matches.
    if (!path) return true;
    // A named move must identify one editable node before creating a folder
    // or moving anything. Chromium allows duplicates across storage roots.
    const auto matches = model->GetNodesByURL(url);
    if (matches.size() != 1) return std::nullopt;
    const auto* node = model->GetMostRecentlyAddedUserNodeForURL(url);
    if (!node || node != matches.front().get()) return std::nullopt;
    const auto* root = FavoriteStorageOtherRoot(model, node);
    const auto current = blanc::favorites::FavoriteFolderPath(node);
    const auto current_key = current ? FavoriteFolderKey(base::UTF8ToUTF16(*current)) : std::nullopt;
    const auto requested_key = FavoriteFolderKey(blanc::favorites::JoinPath(*path));
    if (!requested_key) return std::nullopt;
    if (node->parent() && PermanentRootOf(node->parent()) == root && current_key && *current_key == *requested_key)
      return true;
    const auto* target = blanc::favorites::FindOrCreateFolderPath(model, root, *path);
    if (!target) return std::nullopt;
    if (node->parent() != target)
      model->Move(node, target, target->children().size());
    return true;
  }
  const auto* parent = path ? blanc::favorites::FindOrCreateFolderPath(
                                  model, FavoriteStorageOtherRoot(model, nullptr), *path)
                            : model->other_node();
  if (!parent) return std::nullopt;
  model->AddNewURL(parent, parent->children().size(),
                   title.empty() ? base::UTF8ToUTF16(url.spec()) : title, url);
  return true;
}

// Blanc groups have names, not colours (lowercase labels, at most 40 UTF-16
// units, like Electron's groupTabByName). Chromium's TabGroupId::ToString()
// is the opaque GroupId the Island sees; colour is fixed and never shown.
bool ValidPinnedHome(const GURL& url) {
  if (!url.is_valid() || url.spec().size() > 8192 || url.has_username() || url.has_password()) return false;
  if (url.SchemeIsHTTPOrHTTPS()) return true;
  if (url == GURL("chrome://newtab/") ||
      url == GURL("chrome://blanc-prototype/pages/newtab.html") ||
      url == GURL("chrome://blanc-prototype/pages/mahjong.html") ||
      url == GURL("chrome://blanc-prototype/pages/paint.html")) return true;
  // A local HTML document a tab was granted (N15); never a return target.
  return blanc::SupportedLocalHtmlUrl(url);
}
constexpr size_t kGroupNameMaxLength = 40;
constexpr tab_groups::TabGroupColorId kGroupColor = tab_groups::TabGroupColorId::kGrey;

// Stable mapping from Blanc's eight presets to Chromium's persisted palette.
const char* GroupColor(tab_groups::TabGroupColorId color) {
  switch (color) {
    case tab_groups::TabGroupColorId::kGreen: return "#426c4c";
    case tab_groups::TabGroupColorId::kBlue: return "#376694";
    case tab_groups::TabGroupColorId::kPurple: return "#6757a3";
    case tab_groups::TabGroupColorId::kPink: return "#9b4761";
    case tab_groups::TabGroupColorId::kOrange: return "#974f2a";
    case tab_groups::TabGroupColorId::kYellow: return "#815c02";
    case tab_groups::TabGroupColorId::kCyan: return "#576471";
    case tab_groups::TabGroupColorId::kRed: return "#3a3a3a";
    default: return "";
  }
}

std::u16string GroupName(const std::string& raw) {
  std::u16string trimmed;
  base::TrimWhitespace(base::UTF8ToUTF16(raw), base::TRIM_ALL, &trimmed);
  return trimmed.substr(0, kGroupNameMaxLength);
}

// Groups in cluster order (first tab index), the order Blanc's panel uses.
std::vector<tab_groups::TabGroupId> GroupsInOrder(TabStripModel* model) {
  std::vector<tab_groups::TabGroupId> groups;
  if (!model->SupportsTabGroups()) return groups;
  for (int i = 0; i < model->count(); ++i) {
    const auto group = model->GetTabGroupForTab(i);
    if (group && std::find(groups.begin(), groups.end(), *group) == groups.end())
      groups.push_back(*group);
  }
  return groups;
}

std::optional<tab_groups::TabGroupId> FindGroup(TabStripModel* model,
                                                const std::string& id) {
  for (const auto& group : GroupsInOrder(model)) {
    if (group.ToString() == id) return group;
  }
  return std::nullopt;
}

const tab_groups::TabGroupVisualData* GroupVisuals(TabStripModel* model,
                                                   const tab_groups::TabGroupId& group) {
  auto* record = model->group_model()->GetTabGroup(group);
  return record ? record->visual_data() : nullptr;
}

// Blanc folds a group by the model's collapsed flag alone (panel state, as in
// Electron), so the active tab may sit in a folded group. Since Chromium 160
// a move that reaches the hidden tab strip's selection unfolds such a group
// (TabStrip::SetSelection), so a move puts back every fold it found.
class KeepGroupFolds {
 public:
  explicit KeepGroupFolds(TabStripModel* model) : model_(model) {
    for (const auto& group : GroupsInOrder(model))
      if (model->IsGroupCollapsed(group)) folded_.push_back(group);
  }
  KeepGroupFolds(const KeepGroupFolds&) = delete;
  KeepGroupFolds& operator=(const KeepGroupFolds&) = delete;
  ~KeepGroupFolds() {
    for (const auto& group : folded_) {
      if (!model_->group_model()->ContainsTabGroup(group) ||
          model_->IsGroupCollapsed(group)) continue;
      const auto* visuals = GroupVisuals(model_, group);
      model_->ChangeTabGroupVisuals(group, tab_groups::TabGroupVisualData(
          visuals->title(), visuals->color(), /*is_collapsed=*/true));
    }
  }

 private:
  raw_ptr<TabStripModel> model_;
  std::vector<tab_groups::TabGroupId> folded_;
};

// Session-only, exact-host policy owned by each regular or private profile.
// Mute Site is Chromium's own sound setting for the site (divergence V21,
// owner 2026-11-05 and 2026-11-16), so a muted site stays muted after a
// relaunch and shows in Chromium's site settings. A private profile reads
// the regular profile's sites and keeps its own changes for its session.
bool SiteSoundBlocked(Profile* profile, const GURL& url) {
  auto* map = HostContentSettingsMapFactory::GetForProfile(profile);
  return map && url.SchemeIsHTTPOrHTTPS() &&
      map->GetContentSetting(url, url, ContentSettingsType::SOUND) == CONTENT_SETTING_BLOCK;
}
// As Chromium's own Mute site: unmuting returns the site to the default,
// or allows it when sound is blocked by default.
void SetSiteSoundBlocked(Profile* profile, const GURL& url, bool blocked) {
  auto* map = HostContentSettingsMapFactory::GetForProfile(profile);
  if (!map || !url.SchemeIsHTTPOrHTTPS()) return;
  ContentSetting setting = CONTENT_SETTING_BLOCK;
  if (!blocked) {
    setting = map->GetDefaultContentSetting(ContentSettingsType::SOUND) == CONTENT_SETTING_BLOCK
        ? CONTENT_SETTING_ALLOW : CONTENT_SETTING_DEFAULT;
  }
  map->SetContentSettingDefaultScope(url, url, ContentSettingsType::SOUND, setting);
}
std::string AudioHost(content::WebContents* contents) {
  const GURL& url = contents->GetLastCommittedURL();
  return url.SchemeIsHTTPOrHTTPS() ? std::string(url.host()) : std::string();
}
class SiteMuteTab : public base::SupportsUserData::Data,
                    public content::WebContentsObserver {
 public:
  explicit SiteMuteTab(content::WebContents* contents)
      : content::WebContentsObserver(contents), manual_(contents->IsAudioMuted()) {
    if (auto* tab = tabs::TabInterface::MaybeGetFromContents(contents))
      visible_subscription_ = tab->RegisterDidBecomeVisible(base::BindRepeating(
          [](SiteMuteTab* self, tabs::TabInterface*) { self->Reveal(); }, base::Unretained(this)));
    Apply();
  }
  static SiteMuteTab* Get(content::WebContents* contents) {
    static constexpr char key[] = "blanc-site-mute-tab";
    if (!contents->GetUserData(key)) contents->SetUserData(key, std::make_unique<SiteMuteTab>(contents));
    return static_cast<SiteMuteTab*>(contents->GetUserData(key));
  }
  bool SiteMuted() const {
    return SiteSoundBlocked(Profile::FromBrowserContext(web_contents()->GetBrowserContext()), web_contents()->GetLastCommittedURL());
  }
  void Apply(bool reset = false) {
    const auto host = AudioHost(web_contents());
    if (reset || host != host_) exempt_ = false;
    host_ = host;
    web_contents()->SetAudioMuted(ShownMuted() || background_guard_);
  }
  void ToggleTab() {
    if (ShownMuted()) { manual_ = false; exempt_ = SiteMuted(); }
    else manual_ = true;
    Apply();
  }
  bool ShownMuted() const { return manual_ || (SiteMuted() && !exempt_); }
  bool Guarded() const { return background_guard_; }
  // TabInterface visibility includes both panes of a native split/Glance and
  // is independent of window occlusion. Detached held-Space pages are hidden.
  bool Visible() const {
    const auto* tab = tabs::TabInterface::MaybeGetFromContents(web_contents());
    return tab && tab->IsVisible();
  }
  void NoteMediaStarted() {
    if (!used_media_ && !Visible() && !manual_) background_guard_ = true;
    used_media_ = true;
    Apply();
  }
  void Reveal() {
    if (!background_guard_) return;
    background_guard_ = false;
    Apply();
  }
  void MediaStartedPlaying(const MediaPlayerInfo&, const content::MediaPlayerId&) override {
    NoteMediaStarted();
  }
  void PrimaryPageChanged(content::Page&) override { Apply(); }
 private:
  base::CallbackListSubscription visible_subscription_;
  bool used_media_ = false;
  bool background_guard_ = false;
  bool manual_ = false;
  bool exempt_ = false;
  std::string host_;
};

#include "blanc/browser/ui/mouse_gesture_controller.inc"

// F52 keeps a wall-clock idle stamp, separate from Quiet Tabs' monotonic clock.
constexpr char kArchiveViewedKey[] = "blanc.tab.last-viewed.v1";
constexpr char kArchiveEntriesPref[] = "blanc.tabs.archive_entries";
constexpr char kArchiveNoticePref[] = "blanc.tabs.archive_notice";
class ArchiveViewed : public base::SupportsUserData::Data {
 public:
  explicit ArchiveViewed(content::WebContents* page) : at(page->GetLastActiveTime()), page_(page) {
    if (auto* tab = tabs::TabInterface::MaybeGetFromContents(page))
      visible_ = tab->RegisterDidBecomeVisible(base::BindRepeating(
          [](ArchiveViewed* self, tabs::TabInterface*) { self->Set(base::Time::Now()); }, base::Unretained(this)));
  }
  static ArchiveViewed* Get(content::WebContents* page) {
    if (!page->GetUserData(kArchiveViewedKey)) page->SetUserData(kArchiveViewedKey, std::make_unique<ArchiveViewed>(page));
    return static_cast<ArchiveViewed*>(page->GetUserData(kArchiveViewedKey));
  }
  void Set(base::Time value) { at = value; Save(); }
  void Save() {
    if (page_->GetBrowserContext()->IsOffTheRecord() || page_->GetUserData(blanc::kHeldPageKey) || at.is_null()) return;
    auto* tab = tabs::TabInterface::MaybeGetFromContents(page_);
    auto* browser = tab ? tab->GetBrowserWindowInterface() : nullptr;
    if (browser) if (auto* session = SessionServiceFactory::GetForProfile(browser->GetProfile()))
      session->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(page_),
          kArchiveViewedKey, base::NumberToString(at.InMillisecondsSinceUnixEpoch()));
  }
  base::Time at;
 private:
  raw_ptr<content::WebContents> page_;
  base::CallbackListSubscription visible_;
};
std::optional<base::TimeDelta> ArchiveDelay(Profile* profile) {
  const auto& value = profile->GetPrefs()->GetString("blanc.tabs.archive");
  if (value == "12h") return base::Hours(12);
  if (value == "1d") return base::Days(1);
  if (value == "7d") return base::Days(7);
  if (value == "30d") return base::Days(30);
  return std::nullopt;
}
// Per-profile transient coordination; entries and the once-only notice use
// non-syncable native preferences. Nothing contains PageState or back stacks.
class ArchiveRuntime : public base::SupportsUserData::Data {
 public:
  static ArchiveRuntime* Get(Profile* profile) {
    static constexpr char key[] = "blanc.archive.runtime";
    if (!profile->GetUserData(key)) profile->SetUserData(key, std::make_unique<ArchiveRuntime>());
    return static_cast<ArchiveRuntime*>(profile->GetUserData(key));
  }
  base::Time grace = base::Time::Now() + base::Minutes(10);
  base::Time last_tick;
  bool busy = false;
  std::set<std::string> pending;
};
base::ListValue ArchiveEntries(Profile* profile) {
  base::ListValue result, retained;
  const auto now = base::Time::Now().InMillisecondsFSinceUnixEpoch();
  const auto& stored = profile->GetPrefs()->GetList(kArchiveEntriesPref);
  for (const auto& item : stored) {
    if (!item.is_dict()) continue;
    const auto& row = item.GetDict();
    const auto* id = row.FindString("id"); const auto* url = row.FindString("url");
    const auto when = row.FindDouble("archivedAt");
    if (!id || id->empty() || id->size() > 128 || !url || url->size() > 65536 ||
        !GURL(*url).SchemeIsHTTPOrHTTPS() || !when || !std::isfinite(*when) ||
        now - *when > base::Days(30).InMillisecondsF()) continue;
    const auto bounded = [&](const char* key, size_t limit) {
      const auto* text = row.FindString(key);
      return text ? base::UTF16ToUTF8(base::UTF8ToUTF16(*text).substr(0, limit)) : std::string();
    };
    const auto viewed = row.FindDouble("lastViewedAt");
    auto clean = base::DictValue().Set("id", *id).Set("url", *url)
        .Set("title", bounded("title", 4096)).Set("customTitle", bounded("customTitle", 128))
        .Set("favicon", base::Value()).Set("archivedAt", *when)
        .Set("lastViewedAt", viewed && std::isfinite(*viewed) ? *viewed : *when)
        .Set("spaceName", bounded("spaceName", 128));
    if (!ArchiveRuntime::Get(profile)->pending.contains(*id)) result.Append(clean.Clone());
    retained.Append(std::move(clean));
    if (retained.size() == 500) break;
  }
  if (retained != stored) {
    profile->GetPrefs()->SetList(kArchiveEntriesPref, std::move(retained));
    profile->GetPrefs()->CommitPendingWrite();
  }
  return result;
}
base::Value ArchiveNotice(Profile* profile) {
  const auto& notice = profile->GetPrefs()->GetDict(kArchiveNoticePref);
  const auto* state = notice.FindString("state");
  return state && *state == "pending" && notice.FindInt("count").value_or(0) > 0
      ? base::Value(base::DictValue().Set("count", *notice.FindInt("count"))) : base::Value();
}

// Chromium's download popup hangs from the Island's downloads button. The
// toolbar it would hang from is hidden, so upstream would use its fallback
// for a window without one, the page's top right. Everything else, the
// hidden toolbar's own download button included (its icon state and screen
// reader alerts), stays Chromium's.
class IslandPinnedActions final : public PinnedToolbarActions {
 public:
  IslandPinnedActions(PinnedToolbarActions* inner,
                      base::RepeatingCallback<views::View*()> downloads_anchor)
      : inner_(inner), downloads_anchor_(std::move(downloads_anchor)) {}
  PinnedToolbarActions* inner() const { return inner_; }

  views::BubbleAnchor GetBubbleAnchor(actions::ActionId id) override {
    if (auto* anchor = DownloadsAnchor(id)) return views::BubbleAnchor(anchor);
    return inner_->GetBubbleAnchor(id);
  }
  void GetBubbleAnchorAsync(
      actions::ActionId id,
      base::OnceCallback<void(BubbleAnchorResult)> callback) override {
    if (id != kActionShowDownloads) {
      inner_->GetBubbleAnchorAsync(id, std::move(callback));
      return;
    }
    WaitForDownloadsAnchor(std::move(callback), kDownloadsAnchorTries);
  }
  DownloadButton* GetDownloadButton() override { return inner_->GetDownloadButton(); }
  void UpdateActionState(actions::ActionId id, bool is_active) override {
    inner_->UpdateActionState(id, is_active);
  }
  void ShowActionEphemerallyInToolbar(actions::ActionId id, bool show) override {
    inner_->ShowActionEphemerallyInToolbar(id, show);
  }
  bool IsActionPinned(actions::ActionId id) override { return inner_->IsActionPinned(id); }
  bool IsActionPoppedOut(actions::ActionId id) override { return inner_->IsActionPoppedOut(id); }
  bool IsActionPinnedOrPoppedOut(actions::ActionId id) override {
    return inner_->IsActionPinnedOrPoppedOut(id);
  }
  bool IsActionHighlighted(actions::ActionId id) override { return inner_->IsActionHighlighted(id); }
  void PostOrQueueActionAfterAnimation(base::OnceClosure action) override {
    inner_->PostOrQueueActionAfterAnimation(std::move(action));
  }
  PinnedActionToolbarButton* GetChromeLabsButton() override { return inner_->GetChromeLabsButton(); }
  void UpdatePinnedStateAndAnnounce(actions::ActionId id, bool pin) override {
    inner_->UpdatePinnedStateAndAnnounce(id, pin);
  }
  void MovePinnedAction(actions::ActionId id, int target_index) override {
    inner_->MovePinnedAction(id, target_index);
  }
  void MovePinnedActionBy(actions::ActionId id, int delta) override {
    inner_->MovePinnedActionBy(id, delta);
  }
  bool IsOverflowed(actions::ActionId id) override { return inner_->IsOverflowed(id); }
  views::View* GetContainerView() override { return inner_->GetContainerView(); }
  bool ShouldAnyButtonsOverflow(gfx::Size available_size) const override {
    return inner_->ShouldAnyButtonsOverflow(available_size);
  }
  actions::ActionItem* GetActionItemFor(actions::ActionId id) override {
    return inner_->GetActionItemFor(id);
  }
  const std::vector<actions::ActionId>& PinnedActionIds() const override {
    return inner_->PinnedActionIds();
  }

 private:
  views::View* DownloadsAnchor(actions::ActionId id) const {
    if (id != kActionShowDownloads) return nullptr;
    views::View* anchor = downloads_anchor_.Run();
    return anchor && anchor->IsDrawn() ? anchor : nullptr;
  }
  // A download that finishes at once asks before the Island has shown its
  // downloads button and reported where it is: wait up to a second (20 x 50
  // ms), then Chromium places the popup as it would without a toolbar.
  static constexpr int kDownloadsAnchorTries = 20;
  void WaitForDownloadsAnchor(
      base::OnceCallback<void(BubbleAnchorResult)> callback, int tries_left) {
    if (auto* anchor = DownloadsAnchor(kActionShowDownloads)) {
      std::move(callback).Run(views::BubbleAnchor(anchor));
      return;
    }
    if (tries_left == 0) {
      inner_->GetBubbleAnchorAsync(kActionShowDownloads, std::move(callback));
      return;
    }
    base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
        FROM_HERE,
        base::BindOnce(
            [](base::WeakPtr<IslandPinnedActions> self,
               base::OnceCallback<void(BubbleAnchorResult)> callback,
               int tries_left) {
              if (!self) {
                std::move(callback).Run(base::unexpected(GetAnchorFailureReason::kAnchorNotFound));
                return;
              }
              self->WaitForDownloadsAnchor(std::move(callback), tries_left);
            },
            weak_factory_.GetWeakPtr(), std::move(callback), tries_left - 1),
        base::Milliseconds(50));
  }
  raw_ptr<PinnedToolbarActions> inner_;
  base::RepeatingCallback<views::View*()> downloads_anchor_;
  base::WeakPtrFactory<IslandPinnedActions> weak_factory_{this};
};

// Like Electron's faux header, use the mode of the rendered top two rows.
// Only the active, visible page is sampled. Pixels never leave this process.
// Preserve native controls while giving hidden-menu bubbles a real Island view
// anchor, including before ElementTracker has exposed the startup fallback.
class IslandToolbarProvider final : public ToolbarButtonProvider,
                                    public AppMenuControl,
                                    public views::ViewObserver {
 public:
  IslandToolbarProvider(ToolbarButtonProvider* delegate, views::View* anchor,
                        views::View* toolbar,
                        base::RepeatingCallback<views::View*()> downloads_anchor)
      : delegate_(delegate), anchor_(anchor),
        downloads_anchor_(std::move(downloads_anchor)) {
    toolbar_observation_.Observe(toolbar);
  }
  // Child destructors can query the provider, and the toolbar frees its
  // pinned-actions container before it tells its own observers it is going.
  // Drop the wrapper as either starts to go, and stop forwarding once the
  // toolbar does. Destroying the wrapper also invalidates delayed download work.
  void OnViewHierarchyWillBeDeleted(views::View* view) override {
    const bool container = view == pinned_container_;
    ReleasePinned();
    if (!container) deleting_ = true;
  }
  void OnViewIsDeleting(views::View* view) override {
    const bool container = view == pinned_container_;
    ReleasePinned();
    if (container) return;
    delegate_ = nullptr;
    toolbar_observation_.Reset();
  }
  ~IslandToolbarProvider() override = default;
  AppMenuControl* GetAppMenuControl() override {
    return AppMenu() ? this : nullptr;
  }
  views::BubbleAnchor GetAnchor() override { return views::BubbleAnchor(anchor_); }
  ExtensionsContainerViews* GetExtensionsContainerViews() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetExtensionsContainerViews() : nullptr;
  }
  agents::AgentToolbarButtonsContainer* GetAgentToolbarButtonsContainer() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetAgentToolbarButtonsContainer() : nullptr;
  }
  PinnedToolbarActions* GetPinnedToolbarActions() override {
    auto* toolbar = LiveToolbar();
    auto* inner = toolbar ? toolbar->GetPinnedToolbarActions() : nullptr;
    if (!inner) return nullptr;
    auto* container = inner->GetContainerView();
    if (!container) return inner;
    if (!pinned_ || pinned_->inner() != inner) {
      pinned_observation_.Reset();
      pinned_ = std::make_unique<IslandPinnedActions>(inner, downloads_anchor_);
      pinned_container_ = container;
      pinned_observation_.Observe(container);
    }
    return pinned_.get();
  }
  gfx::Size GetToolbarButtonSize() const override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetToolbarButtonSize() : gfx::Size();
  }
  views::BubbleAnchor GetDefaultExtensionDialogAnchor() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetDefaultExtensionDialogAnchor() : GetAnchor();
  }
  page_actions::PageActionViewInterface* GetPageActionViewInterface(actions::ActionId id) override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetPageActionViewInterface(id) : nullptr;
  }
  gfx::Rect GetFindBarBoundingBox(int bottom) override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetFindBarBoundingBox(bottom) : gfx::Rect();
  }
  void FocusToolbar() override {
    if (auto* toolbar = LiveToolbar()) toolbar->FocusToolbar();
  }
  views::AccessiblePaneView* GetAsAccessiblePaneView() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetAsAccessiblePaneView() : nullptr;
  }
  views::BubbleAnchor GetBubbleAnchor(std::optional<actions::ActionId> id) override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetBubbleAnchor(id) : GetAnchor();
  }
  views::BubbleAnchor GetPageActionBubbleAnchor(actions::ActionId id) override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetPageActionBubbleAnchor(id) : GetAnchor();
  }
  void ZoomChangedForActiveTab(bool show) override {
    if (auto* toolbar = LiveToolbar()) toolbar->ZoomChangedForActiveTab(show);
  }
  AvatarToolbarButtonInterface* GetAvatarToolbarButtonInterface() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetAvatarToolbarButtonInterface() : nullptr;
  }
  ToolbarButton* GetBackButton() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetBackButton() : nullptr;
  }
  ReloadControl* GetReloadButton() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetReloadButton() : nullptr;
  }
  WebUIToolbarWebView* GetWebUIToolbarViewForTesting() override {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetWebUIToolbarViewForTesting() : nullptr;
  }
  bool IsDrawn() const override {
    auto* menu = AppMenu();
    return menu ? menu->IsDrawn() : false;
  }
  bool IsMenuShowing() const override {
    auto* menu = AppMenu();
    return menu ? menu->IsMenuShowing() : false;
  }
  views::DialogDelegate* GetDialogDelegate() override {
    auto* menu = AppMenu();
    return menu ? menu->GetDialogDelegate() : nullptr;
  }
  void CloseMenu() override {
    if (auto* menu = AppMenu()) menu->CloseMenu();
  }
  void ShowMenu() override {
    if (auto* menu = AppMenu()) menu->ShowMenu();
  }
  void ShowMenuWithFlags(int flags) override {
    if (auto* menu = AppMenu()) menu->ShowMenuWithFlags(flags);
  }
  views::MenuItemView* GetRootMenuItemViewForTesting() override {
    auto* menu = AppMenu();
    return menu ? menu->GetRootMenuItemViewForTesting() : nullptr;
  }
  ActionAppMenu* GetActionAppMenuForTesting() override {
    auto* menu = AppMenu();
    return menu ? menu->GetActionAppMenuForTesting() : nullptr;
  }
  void ExecuteCommandForTesting(int id, int flags) override {
    if (auto* menu = AppMenu()) menu->ExecuteCommandForTesting(id, flags);
  }
  void SetMenuTimerForTesting(base::ElapsedTimer timer) override {
    if (auto* menu = AppMenu()) menu->SetMenuTimerForTesting(std::move(timer));
  }
  void AddObserver(AppMenuButtonObserver* observer) override {
    if (auto* menu = AppMenu()) menu->AddObserver(observer);
  }
  void RemoveObserver(AppMenuButtonObserver* observer) override {
    if (auto* menu = AppMenu()) menu->RemoveObserver(observer);
  }
  bool HasFocus() const override {
    auto* menu = AppMenu();
    return menu ? menu->HasFocus() : false;
  }
  void Focus(views::AccessiblePaneView* pane) override {
    if (auto* menu = AppMenu()) menu->Focus(pane);
  }
  void SetTypeAndSeverity(AppMenuIconController::TypeAndSeverity value) override {
    if (auto* menu = AppMenu()) menu->SetTypeAndSeverity(value);
  }
  void SetIsMaximizedOrFullscreen(bool value) override {
    if (auto* menu = AppMenu()) menu->SetIsMaximizedOrFullscreen(value);
  }
  views::View* GetFocusablePaneView() override {
    auto* menu = AppMenu();
    return menu ? menu->GetFocusablePaneView() : nullptr;
  }
 private:
  void ReleasePinned() {
    pinned_.reset();
    pinned_observation_.Reset();
    pinned_container_ = nullptr;
  }
  ToolbarButtonProvider* LiveToolbar() const {
    return deleting_ ? nullptr : delegate_.get();
  }
  AppMenuControl* AppMenu() const {
    auto* toolbar = LiveToolbar();
    return toolbar ? toolbar->GetAppMenuControl() : nullptr;
  }

  bool deleting_ = false;
  base::ScopedObservation<views::View, views::ViewObserver>
      toolbar_observation_{this};
  raw_ptr<views::View> pinned_container_ = nullptr;
  base::ScopedObservation<views::View, views::ViewObserver>
      pinned_observation_{this};
  raw_ptr<ToolbarButtonProvider> delegate_;
  raw_ptr<views::View> anchor_;
  base::RepeatingCallback<views::View*()> downloads_anchor_;
  std::unique_ptr<IslandPinnedActions> pinned_;
};

scoped_refptr<base::SequencedTaskRunner> SpaceRunner();
std::optional<base::DictValue> CaptureNativeSpace(BrowserWindowInterface* browser,
                                                   bool before_close_all = false);
void SaveInheritedSandbox(content::WebContents* tab);
void NoteSpaceTabCount(Profile* profile, const std::string& name, size_t tabs);
bool ValidSpace(const base::DictValue& record);
bool MainDocumentLoading(content::WebContents* tab);
base::DictValue SpaceDisk(base::FilePath path, std::string method,
                         std::string name, base::DictValue capture);


void UpdatePersistentSplitFocus(BrowserWindowInterface* browser);

// Session repair belongs to the profile, not the window that observed a
// cancelled batch close. Generations prevent an older save clearing newer work.
class ClosedSessionRepair : public base::SupportsUserData::Data {
 public:
  uint64_t generation = 0;
  uint64_t saved_generation = 0;
  bool pending() const { return generation != saved_generation; }
};
ClosedSessionRepair* SessionRepair(Profile* profile) {
  static constexpr char key[] = "blanc-closed-session-repair";
  if (!profile->GetUserData(key))
    profile->SetUserData(key, std::make_unique<ClosedSessionRepair>());
  return static_cast<ClosedSessionRepair*>(profile->GetUserData(key));
}

void InitializeMiniShortcut();
void ForgetMiniWindow(BrowserWindowInterface* browser);
// A window that closes before its Island answered spacePendingOpen tells
// the window that asked (below PendingSpaceOpens).
void AbandonPendingSpaceOpen(int session_id);
void TabHandoffWindowClosed(int session_id);
void FirstLaunchSheetClosed(int session_id);
void MiniWindowFocusChanged(BrowserWindowInterface* browser);

// Favorites is a page in a tab of its own (F63; owner, November 18, 2026),
// shown in the Island as shipping's blanc://bookmarks/.
constexpr char kFavoritesPageUrl[] = "chrome://blanc-prototype/pages/bookmarks.html";
bool IsFavoritesPage(const GURL& url) { return url == GURL(kFavoritesPageUrl); }
// Opens Favorites, or switches to the tab already showing it (shipping's
// openInternalPage). A private window opens it in a regular window of its
// profile, as Chromium's bookmark manager does. The navigation runs after
// the current task, so a caller inside a navigation never re-enters it.
bool OpenFavoritesTab(BrowserWindowInterface* browser) {
  if (!browser || !browser->GetProfile()) return false;
  Profile* profile = browser->GetProfile();
  if (profile->IsOffTheRecord() && !profile->IsIncognitoProfile()) return false;
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce(
      [](base::WeakPtr<BrowserWindowInterface> window, base::WeakPtr<Profile> original) {
        if (!window || !original) return;
        const GURL url(kFavoritesPageUrl);
        NavigateParams params = window->GetProfile()->IsOffTheRecord()
            ? NavigateParams(original.get(), url, ui::PAGE_TRANSITION_AUTO_BOOKMARK)
            : NavigateParams(window.get(), url, ui::PAGE_TRANSITION_AUTO_BOOKMARK);
        params.disposition = WindowOpenDisposition::kSingletonTab;
        params.window_action = NavigateParams::WindowAction::kShowWindow;
        Navigate(&params);
      }, browser->GetWeakPtr(), profile->GetOriginalProfile()->GetWeakPtr()));
  return true;
}
// A page's address as the mini window's switcher lists it (#1734 part 2),
// as the snapshot reads it: a start page as blanc://newtab/, Favorites as
// blanc://bookmarks/.
std::string MiniSwitchUrl(content::WebContents* page) {
  const GURL visible = page->GetVisibleURL();
  if (visible == GURL("chrome://newtab/") || IsRegularStartPage(page->GetLastCommittedURL()) || IsRegularStartPage(visible))
    return "blanc://newtab/";
  return IsFavoritesPage(visible) ? "blanc://bookmarks/" : visible.spec();
}

// Which sheet page (and section) a chrome:// address is, if any: shipping's
// utility pages (isUtilityUrl) never open as tabs. chrome://bookmarks opens
// the Favorites tab instead (OpenUtilitySheet).
std::optional<std::pair<std::string, std::string>> UtilityPageFor(const GURL& url) {
  if (!url.SchemeIs(content::kChromeUIScheme)) return std::nullopt;
  const std::string host(url.host());
  if (host == "settings") {
    const bool top = url.path().empty() || url.path() == "/";
    return std::make_pair(host, top && !url.has_ref() ? std::string() : url.spec());
  }
  if (host == "downloads" || host == "bookmarks" || host == "history") return std::make_pair(host, std::string());
  return std::nullopt;
}

namespace {
#if BUILDFLAG(BLANC_LINUX_PACKAGED)
std::string CurrentRecommendedVersion() {
  const auto* state = g_browser_process->GetBuildState();
  const auto& installed = state->installed_version();
  if (state->update_type() != BuildState::UpdateType::kNormalUpdate ||
      !installed || !installed->IsValid() || *installed <= version_info::GetVersion() ||
      UpgradeDetector::GetInstance()->upgrade_notification_stage() ==
          UpgradeDetector::UPGRADE_ANNOYANCE_NONE) {
    return {};
  }
  return installed->GetString();
}

// A pill sends the command as a navigation in its own frame. Unlike the
// host's chrome.send bridge, this IPC carries Chromium's initiator token.
// Cancel it before commit so neither the pill nor the overlay loses its UI.
class RestartToUpdateGate : public content::NavigationThrottle {
 public:
  explicit RestartToUpdateGate(content::NavigationThrottleRegistry& registry)
      : NavigationThrottle(registry) {}
  const char* GetNameForLogging() override { return "BlancRestartToUpdateGate"; }
  ThrottleCheckResult WillStartRequest() override {
    auto* navigation = navigation_handle();
    auto* contents = navigation->GetWebContents();
    auto* main = contents->GetPrimaryMainFrame();
    if (!contents->GetUserData(kOwnerKey) || !main->GetWebUI() ||
        main->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html")) {
      return CANCEL_AND_IGNORE;
    }
    auto* frame = contents->GetFocusedFrame();
    const auto& initiator = navigation->GetInitiatorFrameToken();
    const std::string version = CurrentRecommendedVersion();
    if (navigation->IsRendererInitiated() && navigation->HasUserGesture() &&
        frame && frame->GetParent() == main && frame->HasTransientUserActivation() &&
        frame->GetFrameTreeNodeId() == navigation->GetFrameTreeNodeId() &&
        initiator && *initiator == frame->GetFrameToken() &&
        (frame->GetLastCommittedURL() == GURL("chrome://blanc-prototype/index.html") ||
         frame->GetLastCommittedURL() == GURL("chrome://blanc-prototype/index.html?surface=float")) &&
        !version.empty() && navigation->GetURL().query() == version) {
      // Finish cancelling the navigation before a restart can close its window.
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce(
          [](content::WeakDocumentPtr document, std::string advertised) {
            auto* requester = document.AsRenderFrameHostIfValid();
            if (requester && requester->HasTransientUserActivation() &&
                advertised == CurrentRecommendedVersion()) {
              chrome::AttemptRestart(chrome::RestartReason::kMenuRelaunch);
            }
          }, frame->GetWeakDocumentPtr(), version));
    } else {
      // A stale click gets the authoritative version (empty after rollback).
      main->GetWebUI()->CallJavascriptFunctionUnsafe("blancPrototypeEvent",
          base::Value("update-refused"), base::Value(version));
    }
    return CANCEL_AND_IGNORE;
  }
};
#endif
// A tab in an Island window that starts loading a utility page shows it in
// the sheet instead, from wherever the load came (the address field, a
// Favorite, Chromium's own "Manage" links, a restored entry). A tab opened
// only for that page closes; any other stays where it was.
class UtilityPageGate : public content::NavigationThrottle {
 public:
  explicit UtilityPageGate(content::NavigationThrottleRegistry& registry)
      : content::NavigationThrottle(registry) {}
  const char* GetNameForLogging() override { return "BlancUtilityPageGate"; }
  ThrottleCheckResult WillStartRequest() override { return Check(); }
  ThrottleCheckResult WillRedirectRequest() override { return Check(); }

 private:
  ThrottleCheckResult Check() {
    const auto page = UtilityPageFor(navigation_handle()->GetURL());
    if (!page) return PROCEED;
    auto* contents = navigation_handle()->GetWebContents();
    auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
    if (!browser || !IsIslandWindow(browser) || !OpenUtilitySheet(browser, page->first, page->second)) return PROCEED;
    if (contents->GetController().IsInitialNavigation()) {
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce(
          [](base::WeakPtr<content::WebContents> tab) {
            if (!tab) return;
            auto* window = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(tab.get());
            if (!window) return;
            auto* model = window->GetTabStripModel();
            const int index = model->GetIndexOfWebContents(tab.get());
            if (index != TabStripModel::kNoTab && model->count() > 1) model->CloseWebContentsAt(index, TabCloseTypes::CLOSE_NONE);
          }, contents->GetWeakPtr()));
    }
    return CANCEL_AND_IGNORE;
  }
};
}  // namespace
// Always sites for Blanc Player (protected_media.inc).
void MaybeAddPlayerSiteThrottle(content::NavigationThrottleRegistry& registry);
void AddUtilityPageGate(content::NavigationThrottleRegistry& registry) {
  MaybeAddPlayerSiteThrottle(registry);
#if BUILDFLAG(BLANC_LINUX_PACKAGED)
  const GURL& url = registry.GetNavigationHandle().GetURL();
  if (url.SchemeIs(content::kChromeUIScheme) && url.host() == kHost &&
      url.path() == "/restartToUpdate") {
    registry.AddThrottle(std::make_unique<RestartToUpdateGate>(registry));
    return;
  }
#endif
  if (registry.GetNavigationHandle().IsInPrimaryMainFrame() && UtilityPageFor(registry.GetNavigationHandle().GetURL()))
    registry.AddThrottle(std::make_unique<UtilityPageGate>(registry));
}
class Owner;
// Auto-hide (island_autohide_controller.inc).
void AutoHidePageMove(Owner* owner, const blink::WebInputEvent& event);
// The approach swell (island_proximity_controller.inc).
void IslandProximityPageMove(Owner* owner, const blink::WebInputEvent& event);
void AutoHideActivated(Owner* owner);
void EndGlanceSoon(Owner* owner, int next_reference);
void EndOverlayGlance(Owner* owner, bool focus_active);
views::WebView* OverlayGlanceView(Owner* owner);
void SyncExtensionsPrivacy(Owner* owner);
// Clicking or tabbing into the Glance page over a split makes it the page
// commands act on; into a split pane, that pane. The Island taking focus
// changes nothing.
// The pages' focus manager: the browser window's, which is not the Island's
// own window under native glass on macOS.
views::FocusManager* PagesFocusManager(Owner* owner);
class OverlayFocusListener final : public views::FocusChangeListener {
 public:
  explicit OverlayFocusListener(Owner* owner) : owner_(owner) {}
  ~OverlayFocusListener() override = default;
  void OnWillChangeFocus(views::View*, views::View*) override {}
  void OnDidChangeFocus(views::View*, views::View* now) override;
 private:
  raw_ptr<Owner> owner_;
};


// The Extensions page's branding with Allo filled in from Blanc's bundled
// pages, as Settings loads it (no network request, no CSP change).
const std::u16string& ExtensionsBrandingScript() {
  static const base::NoDestructor<std::u16string> script([] {
    std::u16string text(kBlancExtensionsBranding);
    const auto bytes = blanc::island_resources::Find("pages/allo-variable-latin.woff2");
    base::ReplaceFirstSubstringAfterOffset(&text, 0, u"__BLANC_ALLO__",
                                           bytes ? base::ASCIIToUTF16(base::Base64Encode(*bytes)) : std::u16string());
    return text;
  }());
  return *script;
}

class Owner : public base::SupportsUserData::Data,
              public content::WebContentsObserver,
              public content::RenderWidgetHost::InputEventObserver,
              public content::RenderWidgetHostObserver,
              public TabStripModelObserver {
 public:
  static std::set<Owner*>& Live() {
    static base::NoDestructor<std::set<Owner*>> owners;
    return *owners;
  }
  // The Mac can hide the last window for the Dock without destroying its
  // owner. Hidden windows that hold Space tabs never keep an install alive.
  static void CancelInstallIfLastWindow(BrowserWindowInterface* closing) {
    if (blanc::player::PlayerInstallStatus().stage != blanc::player::InstallStage::kWorking) return;
    for (auto* other : Live()) {
      auto* window = other->browser.get();
      if (!window || window == closing || window->IsDeleteScheduled() || !IsIslandWindow(window)) continue;
#if BUILDFLAG(IS_MAC)
      auto* view = BrowserView::GetBrowserViewForBrowser(window);
      auto* widget = view ? view->GetWidget() : nullptr;
      if (!widget || (!widget->IsVisible() && !widget->IsMinimized())) continue;
#endif
      return;
    }
    blanc::player::CancelPlayerInstall();
  }
  ~Owner() override {
    ForgetMiniWindow(browser);
    AbandonPendingSpaceOpen(session_id);
    TabHandoffWindowClosed(session_id);
    FirstLaunchSheetClosed(session_id);
    Live().erase(this);
    CancelInstallIfLastWindow(nullptr);
#if !BUILDFLAG(IS_MAC)
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&CloseHoldsIfNoOrdinaryWindow));
#endif
  }
  // Chromium's app menu, opened from the strip's menu button where the
  // Island draws one (Windows and Linux; the Mac has its menu bar). The menu
  // points into its model, so the model is declared first and outlives it.
#if BUILDFLAG(IS_LINUX)
  base::RepeatingClosure window_buttons_changed;
#endif
#if BUILDFLAG(IS_MAC)
  std::unique_ptr<blanc::IslandGlassMac> glass;
  base::RepeatingCallback<void(bool)> glass_changed;
  std::vector<gfx::RectF> glass_buttons;
  bool glass_enabled = false;
  views::ViewTracker band_wallpaper;
  views::ViewTracker band_under;
  std::optional<SkColor> band_under_color;
#endif
  // Whether the Extensions button was last drawn for a private tab.
  std::optional<bool> extensions_private;
  std::unique_ptr<AppMenuModel> main_menu_model;
  std::unique_ptr<AppMenu> main_menu;
  // Both point at the window's toolbar and browser, so they are dropped as
  // soon as the menu closes and before the window tears those down.
  void DropMainMenu() { main_menu.reset(); main_menu_model.reset(); }
  std::set<std::string> ratio_recovery_checked;
  int pending_ratio_writes = 0;
  base::WeakPtr<Owner> GetWeakPtr() { return weak_factory_.GetWeakPtr(); }
  uint64_t search_selection_epoch = 1;
  bool identity_registered = false;
  bool initial_window_save_started = false;
  bool initial_window_saved = false;
  bool initial_window_save_failed = false;
  int initial_window_save_failures = 0;
  base::TimeTicks initial_window_retry_at;
  bool recovery_checked = false;
  base::ScopedClosureRunner blocker_recovery_dialog;
  bool space_busy = false;
  std::string space_name;
  std::string space_link_token, space_link_title;
  GURL space_link_url;
  base::WeakPtr<content::WebContents> space_link_source;
  content::WeakDocumentPtr space_link_document;
  std::vector<int> space_pending_ids;
  std::optional<base::DictValue> space_saved;
  std::optional<base::DictValue> space_candidate;
  base::TimeTicks space_candidate_at;
  std::string space_error;
  std::string space_transaction;
  std::optional<base::DictValue> space_expected;
  // The window's session id, kept for ~Owner, when the window is going.
  int session_id = 0;
  explicit Owner(BrowserWindowInterface* value) : session_id(value->GetSessionID().id()), browser(value) {
    blanc::SetUiNavigationGate(&AddUtilityPageGate);
    ObserveLinkRouteProfiles();
    StartSpacesMirror();
    InitializeMiniShortcut();
#if BUILDFLAG(IS_MAC)
    blanc::InstallAppMenus();
#endif
    Live().insert(this);
#if BUILDFLAG(IS_MAC)
    primary = IsIslandWindow(browser) && !IsHoldWindow(browser) &&
        std::ranges::none_of(Live(), [](const Owner* other) { return other->primary; });
#endif
    FollowDevicePageZoom(browser->GetProfile());
    height = strip_height = IslandStripHeight(browser->GetProfile());
    browser->GetTabStripModel()->AddObserver(this);
    for (int i = 0; i < browser->GetTabStripModel()->count(); ++i)
      blanc::quiet::MediaHistory::Get(browser->GetTabStripModel()->GetWebContentsAt(i));
    became_active_ = browser->RegisterDidBecomeActive(base::BindRepeating(
        [](Owner* owner, BrowserWindowInterface*) { AutoHideActivated(owner); MiniWindowFocusChanged(owner->browser); }, base::Unretained(this)));
    became_inactive_ = browser->RegisterDidBecomeInactive(base::BindRepeating(
        [](Owner* owner, BrowserWindowInterface*) { MiniWindowFocusChanged(owner->browser); }, base::Unretained(this)));
  }
  raw_ptr<BrowserWindowInterface> browser;
  raw_ptr<views::WebView> view = nullptr;
  std::unique_ptr<IslandToolbarProvider> toolbar_provider;
  int height = 68;
  // The resting strip at this window's Island size; height above it means a
  // surface is open.
  int strip_height = 68;
  // Auto-hide (F1): shipping's per-window runtime fields (islandRevealed,
  // islandRevealDwell, lastPointer, its timers and islandSlide).
  bool autohide_revealed = false;
  // Acceptance only, as shipping's testHoldIsland: held up as an open popup
  // would hold it, without a pointer or a focused window.
  bool autohide_test_hold = false;
  // An extension's action popup is open, anchored on the Island's
  // Extensions button (ExtensionPopupChanged): it holds the Island up.
  bool extension_popup = false;
#if BUILDFLAG(IS_MAC)
  // Only a popup launched from the Extensions dialog owes focus to a tab.
  base::WeakPtr<content::WebContents> extension_popup_return_tab;
#endif
  // Shipping's primary runtime (macOS): the first ordinary window of a
  // launch, whose red button keeps its tabs for the Dock (HoldWindowOnClose).
  bool primary = false;
  std::optional<blanc::island_autohide::Dwell> autohide_dwell;
  std::optional<gfx::PointF> last_pointer;
  base::OneShotTimer autohide_watch;
  base::OneShotTimer autohide_hide;
  base::OneShotTimer autohide_intro;
  base::RepeatingTimer autohide_slide_timer;
  struct AutoHideSlide {
    double from;
    double to;
    double top;
    base::TimeTicks start;
    base::TimeDelta duration;
  };
  std::optional<AutoHideSlide> autohide_slide;
  int glance_main = -1;
  int glance_reference = -1;
  // The floating card (F34), in the Island's coordinates: where the Glance
  // page sits, and the card's chrome around it that takes the Island's input.
  bool glance_opening = false;
  // Tabs Chromium opened in the background, which the sign-in guard lets go.
  std::set<int> background_opened;
  // The Space a delete took this window out of, for Undo to put it back.
  std::string unbound_space;
  gfx::Rect glance_page;
  std::vector<gfx::Rect> glance_ring;
  // Glance over a split (F53-29/30, shipping v1.47.0): Chromium's split has
  // two page slots, so a Glance opened over a visible split shows its tab in
  // a view of its own, under the Island (which draws the card's frame) and
  // over the split. The tab stays where it is in the tab strip. The panes it
  // opened over keep it while focus moves between them or one of them closes.
  int overlay_glance = -1;
  std::set<int> overlay_panes;
  views::ViewTracker overlay_view;
  // Which page the person last put focus in: the Glance page or a split
  // pane. Focus moving into the Island (find, the panel) leaves it as it was,
  // so page commands keep their page while the Island takes the keyboard.
  bool overlay_focused = false;
  std::unique_ptr<OverlayFocusListener> overlay_focus_listener;
  // The page the window's page commands, find and the Island's page buttons
  // act on: a focused Glance over a split, else the active tab.
  content::WebContents* CommandTarget() {
    auto* overlay = overlay_focused ? OverlayGlanceView(this) : nullptr;
    if (overlay && overlay->web_contents()) return overlay->web_contents();
    return browser->GetTabStripModel()->GetActiveWebContents();
  }
  // Where the reference tab came from. Chromium's split needs its two tabs
  // side by side and alike, so the tab goes back when the Glance ends.
  int glance_origin_index = -1;
  bool glance_origin_pinned = false;
  std::optional<tab_groups::TabGroupId> glance_origin_group;
  // Settings in the sheet (S1.7): Chromium's chrome://settings, a sibling
  // of the Island view placed over the card's body.
  views::ViewTracker settings_sheet;
  bool sync_capture_requested = false;
  // Session IDs never outlive their tabs; validate the native split each read.
  int MainIndex() {
    auto* model = browser->GetTabStripModel();
    int main = -1, reference = -1;
    for (int i = 0; i < model->count(); ++i) {
      const int id = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id();
      if (id == glance_main) main = i;
      if (id == glance_reference) reference = i;
    }
    if (main < 0 || reference < 0 || !model->GetSplitForTab(main) ||
        model->GetSplitForTab(main) != model->GetSplitForTab(reference)) {
      glance_main = glance_reference = -1;
      return model->active_index();
    }
    return model->active_index() == main || model->active_index() == reference
        ? main : model->active_index();
  }
  bool vertical = false;
  int rail_width = 248;
  gfx::Rect extension_bounds;
  // The Island's width when the host measured the bounds around here.
  int geometry_width = 0;
  // The Island's width as its window began to change size, on a Mac, and until
  // that ends (LayoutIsland).
  std::optional<int> resize_width;
  gfx::Rect interactive_bounds;
  // The strip's own menu button, where it draws one (Windows and Linux), in
  // the Island view's coordinates: never part of the window's drag handle.
  gfx::Rect menu_button_bounds;
  // The strip's downloads button, in the Island view's coordinates, empty
  // while it isn't showing; downloads_anchor sits over it for Chromium's
  // download popup (IslandPinnedActions).
  gfx::Rect downloads_button_bounds;
  views::ViewTracker downloads_anchor;
  // The resting Island in the strip, in the Island view's coordinates: never
  // part of the window's drag handle, even while interactive_bounds names
  // something else (a site's permission prompt, a sheet). Without it a
  // pending location prompt turned every click on the Island into a window
  // drag (owner's report, 2026-11-28).
  gfx::Rect pill_bounds;
  // The Island band's current color (host.js syncBandColor): the page's
  // sampled top edge, a theme's frame, the private band or the Start Page
  // backdrop's color. Chromium's infobars take it (InfoBarStyleFor).
  std::optional<SkColor> band_color;
  // Rail hover previews: the group list card's rectangle (host coordinates),
  // which takes the pointer while it shows, and the one tab thumbnail the
  // picture card watches (never a private or quiet tab's).
  gfx::Rect hover_card_bounds;
  bool rail_cards_shown = false;
  std::unique_ptr<ThumbnailImage::Subscription> thumbnail_watch;
  int thumbnail_watch_tab = -1;
  void PublishThumbnail(int tab_id, const std::string& url) {
    auto* host = view ? view->GetWebContents() : nullptr;
    if (url.empty() || tab_id != thumbnail_watch_tab || !host ||
        host->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
        !host->GetPrimaryMainFrame()->IsRenderFrameLive()) return;
    host->GetPrimaryMainFrame()->ExecuteJavaScript(
        base::UTF8ToUTF16(base::StringPrintf("window.BlancPrototypeHost?.tabThumbnail(%d, %s)",
            tab_id, base::GetQuotedJSONString(url).c_str())), base::NullCallback());
  }
  // Auto-hide's floating pill (Island view coordinates): its frame, which the
  // Island view grows to hold, and while it shows the only part of the
  // strip's band a floating Island claims.
  gfx::Rect float_frame;
  gfx::Rect float_bounds;
  // Chromium's Extensions view rides over the floating pill, so it makes the
  // pill's slide (SlideExtensionsWithPill).
  struct ExtensionsPillSlide {
    double from;
    double to;
    base::TimeTicks start;
    base::TimeDelta duration;
  };
  std::optional<ExtensionsPillSlide> extensions_pill_slide;
  base::RepeatingTimer extensions_pill_timer;
  double extensions_pill_y = 0;
  double extensions_pill_target = 0;
  bool extensions_pill_had_frame = false;
  // The approach swell (island_proximity_controller.inc): the page's moves
  // near the Island go to the host at most once a frame, the newest parked
  // meanwhile; and the swell the host measured on the extension slot.
  bool island_pointer_near = false;
  base::OneShotTimer island_pointer_frame;
  std::optional<gfx::Point> island_pointer_pending;
  double extensions_swell_scale = 1;
  double extensions_swell_dx = 0;
  double extensions_swell_dy = 0;
  // The traffic lights' state last set by auto-hide (macOS).
  std::optional<bool> window_buttons_visible;
  base::DictValue split_geometry;
  std::array<int, 2> split_corner_widths = {240, 240};
  std::vector<gfx::Rect> split_hit_regions;
  // The pane the split was last laid out as active.
  int split_active_pane = -1;
  std::string page_tint;

  // The tab's committed favicon as a data URL, encoded once per distinct
  // image rather than on every 300ms snapshot. Private windows report none,
  // as Electron does for private tabs.
  std::string TabFavicon(int tab_id, content::WebContents* contents) {
    if (contents->GetBrowserContext()->IsOffTheRecord()) return std::string();
    // NavigationEntry::GetFavicon() is non-const; the status is read only.
    auto* entry = contents->GetController().GetLastCommittedEntry();
    const content::FaviconStatus* status =
        entry && entry->GetFavicon().valid ? &entry->GetFavicon() : nullptr;
    if (!status || status->image.IsEmpty()) {
      favicon_cache_.erase(tab_id);
      return std::string();
    }
    const std::string key = base::StringPrintf(
        "%s#%u", status->url.spec().c_str(),
        status->image.AsBitmap().getGenerationID());
    auto& cached = favicon_cache_[tab_id];
    if (cached.first != key) cached = {key, FaviconDataUrl(status->image)};
    return cached.second;
  }
  void PruneFaviconCache(const std::set<int>& live_tab_ids) {
    std::erase_if(favicon_cache_, [&](const auto& entry) {
      return !live_tab_ids.contains(entry.first);
    });
  }

  // Search belongs only to this window's active WebContents. The request ID
  // is installed synchronously before Find can reply (including empty pages).
  void FindText(const std::string& query, bool forward, bool new_session) {
    SyncActive();
    if (!web_contents()) return;
    auto options = blink::mojom::FindOptions::New();
    options->forward = forward;
    options->match_case = false;
    options->new_session = new_session || find_request_ < 0 || find_query_ != query;
    if (options->new_session) { find_matches_ = 0; find_ordinal_ = 0; }
    find_query_ = query;
    web_contents()->Find(base::UTF8ToUTF16(query), std::move(options),
        /*skip_delay=*/false, [this](int id) { find_request_ = id; });
  }
  void StopFind(bool reset_ui = false) {
    const bool had_find = find_request_ >= 0;
    find_request_ = -1;
    find_query_.clear();
    find_matches_ = find_ordinal_ = 0;
    if (had_find && web_contents())
      web_contents()->StopFinding(content::STOP_FIND_ACTION_CLEAR_SELECTION);
    if (reset_ui) FindEvent(u"window.BlancPrototypeHost?.findReset()");
  }

  void SyncActive() {
    if (closing_) return;
    auto* active = CommandTarget();
    if (active != web_contents()) {
      StopFind(true);
      Observe(active);
      ResetTint();
      SuppressStorePromotion();
    }
    ObserveInput();
    // A page that became readable without an event of its own (the Island
    // shown again, a window restored) is read once. Never a fresh burst for
    // a page already read, or one whose reads ran out of retries: this runs
    // on every tab-list refresh (#1842). Only a page event tries that again.
    if (!timer_.IsRunning() && !Busy() && sampled_generation_ != generation_ &&
        exhausted_generation_ != generation_ && CanSample())
      RequestSample();
  }
  // Match site colors changed: clear or resample the tint.
  void SiteColorsChanged() {
    if (!closing_) ResetTint();
    // Each Start Page asks again, so its band continuation follows the switch
    // (newtab-adapter.js; the page's reply clears the host's copy when off).
    if (closing_ || !browser) return;
    auto* model = browser->GetTabStripModel();
    for (int i = 0; i < model->count(); ++i) {
      auto* frame = model->GetWebContentsAt(i)->GetPrimaryMainFrame();
      if (!frame || !frame->IsRenderFrameLive() || frame->IsErrorDocument() ||
          !IsBandStartPage(frame->GetLastCommittedURL()) ||
          !content::ChildProcessSecurityPolicy::GetInstance()->HasWebUIBindings(
              frame->GetProcess()->GetID())) continue;
      frame->ExecuteJavaScript(u"window.blancIslandBackdropRefresh?.()", base::NullCallback());
    }
  }

 private:
  void FindEvent(const std::u16string& script) {
    auto* host = view ? view->GetWebContents() : nullptr;
    auto* frame = host ? host->GetPrimaryMainFrame() : nullptr;
    // An error document can retain the host URL without WebUI bindings. Startup
    // navigation may notify StopFind in that state; never inject into it or
    // weaken Chromium's ExecuteJavaScript security precondition.
    if (!frame || !frame->IsRenderFrameLive() || frame->IsErrorDocument() ||
        frame->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
        !content::ChildProcessSecurityPolicy::GetInstance()->HasWebUIBindings(
            frame->GetProcess()->GetID())) return;
    frame->ExecuteJavaScript(script, base::NullCallback());
  }
  void DidReceiveFindReply(int request_id, int matches, const gfx::Rect&,
                           int ordinal, bool final_update) override {
    if (find_request_ < 0 || request_id != find_request_ || !web_contents() ||
        CommandTarget() != web_contents()) return;
    if (matches >= 0) find_matches_ = matches;
    if (ordinal >= 0) find_ordinal_ = ordinal;
    FindEvent(base::UTF8ToUTF16(base::StringPrintf(
        "window.BlancPrototypeHost?.findResult(%d,%d,%d,%s)",
        sessions::SessionTabHelper::IdForTab(web_contents()).id(),
        find_ordinal_, find_matches_, final_update ? "true" : "false")));
  }
  int find_request_ = -1;
  int find_matches_ = 0;
  int find_ordinal_ = 0;
  std::string find_query_;
  bool CanTint() const {
    // A private tab's site never tints the Island (shipping samples nothing
    // from it), in a private window or an ordinary one; Match site colors
    // off keeps the Island on the theme's background.
    if (closing_ || !web_contents() || web_contents()->GetBrowserContext()->IsOffTheRecord()) return false;
    if (!browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetBoolean(kIslandSiteColorsPref)) return false;
    const auto& url = web_contents()->GetPrimaryMainFrame()->GetLastCommittedURL();
    return url.SchemeIsHTTPOrHTTPS() || url.SchemeIs("chrome-extension") || IsRegularStartPage(url);
  }
  bool CanSample() const {
    return CanTint() &&
        browser->GetTabStripModel()->GetActiveWebContents() == web_contents() &&
        !web_contents()->IsLoading() &&
        web_contents()->GetVisibility() == content::Visibility::VISIBLE &&
        view && view->GetVisible() && view->GetWidget() &&
        view->GetWidget()->IsVisible() && !view->GetWidget()->IsMinimized();
  }
  void Publish(const std::string& color) {
    if (page_tint == color) return;
    page_tint = color;
    auto* host = view ? view->GetWebContents() : nullptr;
    if (!host || !web_contents() || host->GetLastCommittedURL() !=
        GURL("chrome://blanc-prototype/host.html") ||
        !host->GetPrimaryMainFrame()->IsRenderFrameLive()) return;
    host->GetPrimaryMainFrame()->ExecuteJavaScript(
        base::UTF8ToUTF16(base::StringPrintf(
            "window.BlancPrototypeHost?.pageTint(%d, %s)",
            sessions::SessionTabHelper::IdForTab(web_contents()).id(),
            base::GetQuotedJSONString(color).c_str())), base::NullCallback());
  }
  void ResetTint() {
    ++generation_;
    timer_.Stop();
    // theme-color is provisional; rendered pixels are authoritative.
    const auto theme = CanTint() ? web_contents()->GetThemeColor() : std::nullopt;
    Publish(theme ? Hex(*theme) : "");
    RequestSample();
  }
  static std::string Hex(SkColor color) {
    return base::StringPrintf("#%02x%02x%02x", SkColorGetR(color),
                              SkColorGetG(color), SkColorGetB(color));
  }
  // Reading the page is a copy of its surface, which on Windows makes Viz
  // draw that frame another way (no DirectComposition overlays for the pass,
  // full damage). White flashes reported on Intel graphics came at the old
  // 250ms idle read's rhythm (#1842), so the page is read only after something
  // that can change it: input, loads, paints, its background or theme color,
  // navigations, visibility. Between those, nothing is copied.
  void RequestSample() {
    burst_until_ = base::TimeTicks::Now() + base::Milliseconds(2400);
    retries_ = 0;
    Arm(base::Milliseconds(80));
  }
  // The surface can't be read yet: try again a few times, then wait for the
  // next event instead of polling.
  void Retry() {
    if (++retries_ <= kMaxSampleRetries) Arm(base::Seconds(1));
    else exhausted_generation_ = generation_;
  }
  // The pointer came to rest near the top of the page, where a hover style
  // can recolor the strip the tint reads; read it once. Lower down a hover
  // can't reach that strip, so moving over links there reads nothing.
  void PointerSettled() {
    retries_ = 0;
    Arm(base::Milliseconds(80));
  }
  static constexpr float kHoverReadBand = 200;
  static constexpr int kMaxSampleRetries = 5;
  void Arm(base::TimeDelta interval) {
    if (Busy() || !CanSample()) return;
    const auto delay = std::max(base::TimeDelta(),
        last_sample_ + interval - base::TimeTicks::Now());
    timer_.Start(FROM_HERE, delay, this, &Owner::Sample);
  }
  void Sample() {
    if (Busy() || !CanSample()) return;
    last_sample_ = base::TimeTicks::Now();
    if (base::FeatureList::IsEnabled(kBlancIslandTintFromStyles)) {
      auto* frame = web_contents()->GetPrimaryMainFrame();
      if (!frame->IsRenderFrameLive()) {
        Retry();
        return;
      }
      in_flight_ = true;
      frame->ExecuteJavaScriptInIsolatedWorld(kIslandTintProbe,
          base::BindOnce(&Owner::StylesReady, weak_factory_.GetWeakPtr(), generation_,
                         ++read_id_),
          ISOLATED_WORLD_ID_CHROME_INTERNAL);
      return;
    }
    auto* surface = web_contents()->GetRenderWidgetHostView();
    if (!surface || !surface->IsSurfaceAvailableForCopy() ||
        surface->GetViewBounds().IsEmpty()) {
      Retry();
      return;
    }
    in_flight_ = true;
    surface->CopyFromSurface(
        gfx::Rect(0, 0, surface->GetViewBounds().width(), 2), gfx::Size(),
        base::Seconds(1), base::BindPostTaskToCurrentDefault(base::BindOnce(
            &Owner::SampleReady, weak_factory_.GetWeakPtr(), generation_)));
  }
  void StylesReady(int generation, int read, base::Value value) {
    // An answer to a read given up on (see Busy) is stale.
    if (read != read_id_) return;
    in_flight_ = false;
    if (generation == generation_ && CanSample()) {
      sampled_generation_ = generation;
      const std::string* color = value.GetIfString();
      if (color && color->size() == 7 && (*color)[0] == '#' &&
          std::ranges::all_of(color->substr(1), [](char c) { return base::IsHexDigit(c); })) {
        styled_generation_ = generation;
        if (*color != page_tint) {
          Publish(*color);
          burst_until_ = std::max(burst_until_,
              base::TimeTicks::Now() + base::Milliseconds(1200));
        }
      } else if (styled_generation_ != generation) {
        // Nothing read on this page yet: follow its theme-color, which it may
        // have set or changed since it was shown. A color read earlier stays.
        const auto theme = web_contents()->GetThemeColor();
        Publish(theme ? Hex(*theme) : "");
      }
    }
    if (base::TimeTicks::Now() < burst_until_) Arm(base::Milliseconds(80));
  }
  // A read whose answer hasn't come in two seconds (a hung or departed
  // renderer) is given up: its answer is ignored, and only a page event tries
  // this page again, never the tab-list refresh.
  bool Busy() {
    if (!in_flight_) return false;
    if (base::TimeTicks::Now() - last_sample_ < base::Seconds(2)) return true;
    in_flight_ = false;
    ++read_id_;
    exhausted_generation_ = generation_;
    return false;
  }
  void SampleReady(int generation, const content::CopyFromSurfaceResult& result) {
    in_flight_ = false;
    // A navigation, hidden/closed tab or tab switch invalidates pending pixels.
    if (generation == generation_ && CanSample() && !result.has_value()) {
      Retry();
      return;
    }
    if (generation == generation_ && CanSample() && result.has_value()) {
      // Capture pixels carry the display color space. CSS hex is sRGB;
      // reading raw components would tint the header differently on P3 Macs.
      SkBitmap bitmap;
      if (result->bitmap.drawsNothing() ||
          !bitmap.tryAllocPixels(SkImageInfo::MakeN32Premul(
              result->bitmap.width(), result->bitmap.height(),
              SkColorSpace::MakeSRGB())) ||
          !result->bitmap.readPixels(bitmap.pixmap())) {
        Retry();
        return;
      }
      sampled_generation_ = generation;
      std::map<SkColor, int> counts;
      for (int y = 0; y < bitmap.height(); ++y)
        for (int x = 0; x < bitmap.width(); x += 4)
          ++counts[bitmap.getColor(x, y)];
      int best_count = 0;
      SkColor best = SK_ColorTRANSPARENT;
      for (int y = 0; y < bitmap.height(); ++y) {
        for (int x = 0; x < bitmap.width(); x += 4) {
          const SkColor color = bitmap.getColor(x, y);
          if (counts[color] > best_count) {
            best = color;
            best_count = counts[color];
          }
        }
      }
      if (best_count && SkColorGetA(best) == SK_AlphaOPAQUE &&
          Hex(best) != page_tint) {
        Publish(Hex(best));
        burst_until_ = std::max(burst_until_,
            base::TimeTicks::Now() + base::Milliseconds(1200));
      }
    }
    // Keep following the page through a burst (a scroll, a fade); once it
    // ends, stop until the next event (#1842).
    if (base::TimeTicks::Now() < burst_until_) Arm(base::Milliseconds(80));
  }
  void OnTabStripModelChanged(TabStripModel*, const TabStripModelChange& change,
                              const TabStripSelectionChange& selection) override {
    // The picture card's watch ends with its tab (closed or moved away).
    if (thumbnail_watch_tab >= 0 && change.type() == TabStripModelChange::kRemoved) {
      for (const auto& removed : change.GetRemove()->contents)
        if (sessions::SessionTabHelper::IdForTab(removed.contents).id() == thumbnail_watch_tab) {
          thumbnail_watch.reset();
          thumbnail_watch_tab = -1;
        }
    }
    // A tab that arrives without taking over was opened in the background.
    if (change.type() == TabStripModelChange::kInserted) {
      for (const auto& inserted : change.GetInsert()->contents)
        if (inserted.contents != SelectionContents(selection.new_state))
          background_opened.insert(sessions::SessionTabHelper::IdForTab(inserted.contents).id());
    }
    // A Glance over a split stays while focus moves between the panes it
    // opened over or one of them closes; any other switch, or its own tab
    // leaving the window, ends it.
    if (overlay_glance >= 0) {
      bool gone = false;
      if (change.type() == TabStripModelChange::kRemoved)
        for (const auto& removed : change.GetRemove()->contents)
          gone |= sessions::SessionTabHelper::IdForTab(removed.contents).id() == overlay_glance;
      if (gone || (selection.active_tab_changed() && SelectionContents(selection.new_state) &&
          !overlay_panes.contains(sessions::SessionTabHelper::IdForTab(SelectionContents(selection.new_state)).id())))
        EndOverlayGlance(this, false);
    }
    // A Glance belongs to the page it opened over: switching away ends it.
    if (selection.active_tab_changed() && glance_main >= 0 && SelectionContents(selection.new_state)) {
      const int id = sessions::SessionTabHelper::IdForTab(SelectionContents(selection.new_state)).id();
      if (id != glance_main && id != glance_reference) {
        // A link that opens a new tab from the Glance page lands in the Glance.
        auto* entry = SelectionContents(selection.new_state)->GetController().GetPendingEntry();
        if (!entry) entry = SelectionContents(selection.new_state)->GetController().GetLastCommittedEntry();
        const bool from_glance = change.type() == TabStripModelChange::kInserted && SelectionContents(selection.old_state) &&
            sessions::SessionTabHelper::IdForTab(SelectionContents(selection.old_state)).id() == glance_reference &&
            entry && ui::PageTransitionCoreTypeIs(entry->GetTransitionType(), ui::PAGE_TRANSITION_LINK);
        EndGlanceSoon(this, from_glance ? id : -1);
      }
    }
    if (change.type() == TabStripModelChange::kInserted) {
      for (const auto& inserted : change.GetInsert()->contents) {
        blanc::quiet::MediaHistory::Get(inserted.contents, true);
        NoteInheritedSandbox(inserted.contents);
        // Shipping opens link children ungrouped, at the end with the other
        // ungrouped tabs (owner, October 2026). Chromium puts a tab opened
        // from a grouped tab into that group as it inserts it; Blanc's own
        // group commands join a group only after inserting.
        auto* model = browser->GetTabStripModel();
        const int index = model->GetIndexOfWebContents(inserted.contents);
        // A link child's first navigation is a link; Blanc's own new tabs
        // (New Tab Below, which Chromium also gives an opener) are typed.
        auto* entry = inserted.contents->GetController().GetPendingEntry();
        if (!entry) entry = inserted.contents->GetController().GetLastCommittedEntry();
        const bool from_link = !entry || ui::PageTransitionCoreTypeIs(entry->GetTransitionType(),
                                                                      ui::PAGE_TRANSITION_LINK);
        if (index != TabStripModel::kNoTab && from_link && model->GetTabGroupForTab(index) &&
            model->GetOpenerOfTabAt(index)) {
          base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce(
              [](base::WeakPtr<Owner> owner, base::WeakPtr<content::WebContents> contents) {
                if (!owner || !contents) return;
                auto* model = owner->browser->GetTabStripModel();
                const int at = model->GetIndexOfWebContents(contents.get());
                if (at == TabStripModel::kNoTab || !model->GetTabGroupForTab(at)) return;
                RemovePinnedGroup(model, {at});
                const int now = model->GetIndexOfWebContents(contents.get());
                if (now != TabStripModel::kNoTab) model->MoveWebContentsAt(now, model->count() - 1, false);
              }, GetWeakPtr(), inserted.contents->GetWeakPtr()));
        }
      }
    }
    for (int i = 0; i < browser->GetTabStripModel()->count(); ++i) {
      auto* tab = browser->GetTabStripModel()->GetWebContentsAt(i);
      SiteMuteTab::Get(tab);
      MouseGestureTab::Install(tab);
      ArchiveViewed::Get(tab)->Save();
    }
    if (!selection.active_tab_changed()) return;
    ++search_selection_epoch;
    UpdatePersistentSplitFocus(browser);
    SyncActive();
    SyncExtensionsPrivacy(this);
    // Chromium moves a split's active pane without a layout, but the corner
    // labels are laid out by which pane that is (AdjustSplitLayout).
    if (!split_geometry.empty())
      if (auto* browser_view = BrowserView::GetBrowserViewForBrowser(browser))
        browser_view->multi_contents_view()->InvalidateLayout();
    auto* host = view ? view->GetWebContents() : nullptr;
    if (host && host->GetLastCommittedURL() ==
        GURL("chrome://blanc-prototype/host.html") &&
        host->GetPrimaryMainFrame()->IsRenderFrameLive()) {
      // Native keyboard/tab changes must not wait for the 300ms snapshot poll.
      host->GetPrimaryMainFrame()->ExecuteJavaScript(
          u"window.BlancPrototypeHost?.refresh()", base::NullCallback());
    }
  }
  void WillCloseAllTabs(TabStripModel*) override {
    // Capture while the model still contains its tabs, bypassing the UI poll
    // and debounce. The existing BLOCK_SHUTDOWN sequence orders this after any
    // in-flight autosave; the task owns values, never this closing window.
    if (space_name.empty() || !space_error.empty()) return;
    auto capture = CaptureNativeSpace(browser, true);
    if (!capture) return;
    NoteSpaceTabCount(browser->GetProfile(), space_name, capture->FindList("tabs")->size());
    SpaceRunner()->PostTask(FROM_HERE, base::BindOnce(
        [](base::FilePath path, std::string name, base::DictValue data) {
          auto result = SpaceDisk(std::move(path), "previewSpaceSave", std::move(name), std::move(data));
          if (const auto* error = result.FindString("error")) LOG(ERROR) << "Blanc Spaces exit flush: " << *error;
        }, browser->GetProfile()->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
        space_name, std::move(*capture)));
  }
  void OnTabStripModelDestroyed(TabStripModel*) override {
    if (pending_ratio_writes && !browser->GetProfile()->IsOffTheRecord()) {
      // Run after native WindowClosed records its close command. This task
      // outlives the UI owner and never rebuilds a last-window session away.
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
          base::BindOnce([](base::WeakPtr<Profile> profile) {
            if (profile)
              if (auto* session = SessionServiceFactory::GetForProfile(profile.get()))
                session->SaveAndFlushSession(base::DoNothing());
          }, browser->GetProfile()->GetWeakPtr()));
    }
    closing_ = true;
    timer_.Stop();
    weak_factory_.InvalidateWeakPtrs();
    input_observation_.Reset();
    widget_observation_.Reset();
    Observe(nullptr);
  }
  void ObserveInput() {
    auto* surface = web_contents() ? web_contents()->GetRenderWidgetHostView() : nullptr;
    auto* widget = surface ? surface->GetRenderWidgetHost() : nullptr;
    if (widget == input_observation_.GetSource()) return;
    input_observation_.Reset();
    widget_observation_.Reset();
    if (widget) {
      widget_observation_.Observe(widget);
      input_observation_.Observe(widget);
    }
  }
  void OnInputEvent(const content::RenderWidgetHost&,
                    const blink::WebInputEvent& event,
                    InputEventSource) override {
    // A key, click or scroll in the page closes the rail's hover cards.
    if (rail_cards_shown) {
      const auto type = event.GetType();
      using Type = blink::WebInputEvent::Type;
      if (type == Type::kRawKeyDown || type == Type::kKeyDown || type == Type::kMouseDown ||
          type == Type::kMouseWheel || type == Type::kGestureTapDown) {
        rail_cards_shown = false;
        auto* host = view ? view->GetWebContents() : nullptr;
        if (host && host->GetLastCommittedURL() == GURL("chrome://blanc-prototype/host.html") &&
            host->GetPrimaryMainFrame()->IsRenderFrameLive())
          host->GetPrimaryMainFrame()->ExecuteJavaScript(
              u"window.BlancPrototypeHost?.railDismiss('page')", base::NullCallback());
      }
    }
    // A click in the page closes the open Island, as shipping's overlay blur
    // does. The host's own blur covers the first click, which moves focus
    // to the page; once the page has focus (it took it as the panel opened,
    // or a click dismissed a right-click menu in the panel), later clicks
    // move no focus and left the panel open (owner's report, 2026-11-28).
    if (height > strip_height &&
        (event.GetType() == blink::WebInputEvent::Type::kMouseDown ||
         event.GetType() == blink::WebInputEvent::Type::kGestureTapDown)) {
      auto* host = view ? view->GetWebContents() : nullptr;
      if (host && host->GetLastCommittedURL() == GURL("chrome://blanc-prototype/host.html") &&
          host->GetPrimaryMainFrame()->IsRenderFrameLive())
        host->GetPrimaryMainFrame()->ExecuteJavaScript(
            u"window.BlancPrototypeHost?.pageClick?.()", base::NullCallback());
    }
    // Wheel/gesture updates include inertial scrolling, unlike the
    // WebContents interaction callback which only reports scroll start.
    if (event.GetType() != blink::WebInputEvent::Type::kMouseMove) {
      RequestSample();
    } else {
      AutoHidePageMove(this, event);
      IslandProximityPageMove(this, event);
      if (static_cast<const blink::WebMouseEvent&>(event).PositionInWidget().y() < kHoverReadBand)
        pointer_settle_.Start(FROM_HERE, base::Milliseconds(300), this, &Owner::PointerSettled);
    }
  }
  void RenderWidgetHostDidUpdateVisualProperties(content::RenderWidgetHost*) override {
    RequestSample();
  }
  void RenderWidgetHostDestroyed(content::RenderWidgetHost*) override {
    input_observation_.Reset();
    widget_observation_.Reset();
    ++generation_;
    timer_.Stop();
  }
  void RenderFrameDeleted(content::RenderFrameHost* frame) override {
    // The PDF renderer can die while its outer page remains live. Retire the
    // search session when its PDF frame disappears; late replies must not
    // repopulate the capsule. Ordinary subframe removal keeps parent find live.
    if (frame->GetProcess()->IsPdf()) ResetFindAfterRendererLoss();
  }
  void PrimaryMainFrameRenderProcessGone(base::TerminationStatus) override {
    ResetFindAfterRendererLoss();
  }
  void ResetFindAfterRendererLoss() {
    // A crashed renderer cannot complete its pending find. Retire the session
    // without sending StopFinding to the dead process, and clear stale UI.
    find_request_ = -1;
    find_query_.clear();
    find_matches_ = find_ordinal_ = 0;
    FindEvent(u"window.BlancPrototypeHost?.findReset()");
  }
  void PrimaryPageChanged(content::Page&) override {
    StopFind(true);
    ObserveInput();
    ResetTint();
    TelemetryNotePage(web_contents());
  }
  void SuppressStorePromotion() {
    if (!web_contents()) return;
    auto* frame = web_contents()->GetPrimaryMainFrame();
    const GURL& url = frame->GetLastCommittedURL();
    if (frame->IsRenderFrameLive() && url.scheme() == "chrome" && url.host() == "extensions") {
      frame->ExecuteJavaScript(ExtensionsBrandingScript(), base::NullCallback());
      return;
    }
    if (!frame->IsRenderFrameLive() || url.scheme() != "https" ||
        url.host() != "chromewebstore.google.com" || url.EffectiveIntPort() != 443) return;
    frame->ExecuteJavaScriptInIsolatedWorld(kBlancWebStorePromotion,
        base::NullCallback(), ISOLATED_WORLD_ID_CHROME_INTERNAL);
  }
  void DidStopLoading() override { RequestSample(); SuppressStorePromotion(); }
  void DidFirstVisuallyNonEmptyPaint() override { RequestSample(); SuppressStorePromotion(); }
  void DidGetUserInteraction(const blink::WebInputEvent&) override { RequestSample(); }
  void OnBackgroundColorChanged() override { RequestSample(); }
  void DidChangeThemeColor() override { RequestSample(); }
  // A single-page app's route changes the page with no load; the idle read
  // used to catch it (#1842).
  void DidFinishNavigation(content::NavigationHandle* handle) override {
    if (handle->IsInPrimaryMainFrame() && handle->IsSameDocument() && handle->HasCommitted())
      RequestSample();
  }
  void OnVisibilityChanged(content::Visibility visibility) override {
    ++generation_;
    timer_.Stop();
    if (visibility == content::Visibility::VISIBLE) RequestSample();
  }
  void WebContentsDestroyed() override {
    find_request_ = -1;
    FindEvent(u"window.BlancPrototypeHost?.findReset()");
    ++generation_;
    timer_.Stop();
    page_tint.clear();
    input_observation_.Reset();
    widget_observation_.Reset();
    Observe(nullptr);
  }
  int generation_ = 0;
  bool in_flight_ = false;
  bool closing_ = false;
  std::map<int, std::pair<std::string, std::string>> favicon_cache_;
  base::TimeTicks last_sample_;
  base::TimeTicks burst_until_;
  // The generation last read successfully, the one whose reads ran out of
  // retries, how many unreadable tries the current request has spent, and the
  // wait for the pointer to rest near the top of the page.
  int sampled_generation_ = -1;
  int exhausted_generation_ = -1;
  // The page generation a style read last found a color for, and the id of
  // the style read in flight.
  int styled_generation_ = -1;
  int read_id_ = 0;
  int retries_ = 0;
  base::OneShotTimer pointer_settle_;
  // Events start 80ms bursts; there is no idle read between them (#1842).
  base::OneShotTimer timer_;
  base::ScopedObservation<content::RenderWidgetHost,
      content::RenderWidgetHost::InputEventObserver> input_observation_{this};
  base::ScopedObservation<content::RenderWidgetHost,
      content::RenderWidgetHostObserver> widget_observation_{this};
  base::CallbackListSubscription became_active_, became_inactive_;
  base::WeakPtrFactory<Owner> weak_factory_{this};
};

bool IsPageFullscreen(BrowserWindowInterface* browser) {
  auto* manager = ExclusiveAccessManager::From(browser);
  return manager && manager->fullscreen_controller()->IsWindowFullscreenForTabOrPending();
}

Owner* GetOwner(content::WebContents* contents) {
  return static_cast<Owner*>(contents->GetUserData(kOwnerKey));
}

void DispatchMouseGesture(base::WeakPtr<content::WebContents> page,
    content::WeakDocumentPtr document, std::string action) {
  if (!page || document.AsRenderFrameHostIfValid() != page->GetPrimaryMainFrame()) return;
  auto* tab = tabs::TabInterface::MaybeGetFromContents(page.get());
  auto* browser = tab ? tab->GetBrowserWindowInterface() : nullptr;
  if (!tab || !tab->IsVisible() || !browser || browser->IsDeleteScheduled()) return;
  auto& controller = page->GetController();
  if (action == "back") { if (controller.CanGoBack()) controller.GoBack(); return; }
  if (action == "forward") { if (controller.CanGoForward()) controller.GoForward(); return; }
  if (action == "reload") { controller.Reload(content::ReloadType::NORMAL, true); return; }
  if (action == "newTab") {
    if (blanc::private_tabs::IsPrivateTab(page.get()) && !browser->GetProfile()->IsOffTheRecord()) NewPrivateTab(browser, GURL());
    else chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, true);
    OpenIsland(browser, true); return;
  }
  if (action == "previousTab" || action == "nextTab") {
    chrome::ExecuteCommand(browser, action == "previousTab" ? IDC_SELECT_PREVIOUS_TAB : IDC_SELECT_NEXT_TAB); return;
  }
  if (action == "island") { OpenIsland(browser); return; }
  // Reuse the Island's native close/restore pipeline, including held pages,
  // beforeunload, batch restore and the surviving blank on last ordinary tab.
  for (auto* owner : Owner::Live()) {
    if (owner->browser != browser || !owner->view) continue;
    auto* host = owner->view->GetWebContents();
    if (!host || host->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") || !host->GetPrimaryMainFrame()->IsRenderFrameLive()) return;
    const std::string js = action == "closeTab" ?
        "window.BlancPrototypeHost?.api.closeTab('" + base::NumberToString(sessions::SessionTabHelper::IdForTab(page.get()).id()) + "')" :
        "window.BlancPrototypeHost?.api.reopenClosedTab()";
    if (action == "closeTab" || action == "reopenTab") host->GetPrimaryMainFrame()->ExecuteJavaScript(base::UTF8ToUTF16(js), base::NullCallback());
    return;
  }
}

// The page and the Island, which (native glass on macOS) can be in different
// windows: views converts within one widget only.
void ConvertPointToIsland(const views::View* source, const views::View* island, gfx::Point* point) {
  if (source->GetWidget() == island->GetWidget()) {
    views::View::ConvertPointToTarget(source, island, point);
    return;
  }
  views::View::ConvertPointToScreen(source, point);
  views::View::ConvertPointFromScreen(island, point);
}
#include "blanc/browser/ui/island_autohide_controller.inc"
#include "blanc/browser/ui/island_proximity_controller.inc"

#if BUILDFLAG(IS_MAC)
// Phase 4 spike: native Liquid Glass for the Island's own window (below).
void CreateIslandGlass(Owner* owner);
void SendGlassButtons(Owner* owner);
void SetIslandGlassTone(Owner* owner, std::optional<bool> dark);
// The key window follows focus between the Island's window and the browser's.
void ActivateIslandWindow(Owner* owner);
void ActivateBrowserWindow(Owner* owner);
bool IslandWindowActive(Owner* owner);
#else
void ActivateIslandWindow(Owner*) {}
void ActivateBrowserWindow(Owner*) {}
bool IslandWindowActive(Owner*) { return false; }
#endif
// Chromium activates the browser window before most tab context-menu
// commands (MaybeActivateBrowserWindow in tab_strip_model.cc). Asked for from
// the Island's own window, the key goes back to it, so an open panel stays.
void IslandTabCommand(Owner* owner, TabStripModel* model, int index,
                      TabStripModel::ContextMenuCommand command) {
  const bool island_key = IslandWindowActive(owner);
  model->ExecuteContextMenuCommand(index, command);
  if (island_key) ActivateIslandWindow(owner);
}
// The transparent area beside the rail must remain owned by the web page.
class IslandView : public views::WebView, public views::ViewTargeterDelegate {
 public:
  explicit IslandView(Profile* profile) : views::WebView(profile) {
    SetEventTargeter(std::make_unique<views::ViewTargeter>(this));
  }
  // The browser view the Island lays out against. With native glass the
  // Island's own window is its parent, so never assume parent() is it.
  views::View* Host() const {
    auto* owner = GetOwner(const_cast<IslandView*>(this)->GetWebContents());
    auto* browser_view = owner ? BrowserView::GetBrowserViewForBrowser(owner->browser.get()) : nullptr;
    return browser_view ? static_cast<views::View*>(browser_view) : const_cast<views::View*>(parent());
  }
#if BUILDFLAG(IS_LINUX)
  // The page can be fullscreen with the Island hidden. These two shortcuts
  // belong to the browser window and follow its activation/visibility.
  bool CanHandleAccelerators() const override {
    return parent() && parent()->CanHandleAccelerators();
  }
  bool AcceleratorPressed(const ui::Accelerator& accelerator) override {
    return parent() && blanc::DispatchTabSwitchAccelerator(*parent(), accelerator);
  }
#endif
  bool DoesIntersectRect(const views::View*, const gfx::Rect& rect) const override {
    auto* owner = GetOwner(const_cast<IslandView*>(this)->GetWebContents());
    if (!owner) return GetLocalBounds().Intersects(rect);
    if (owner->float_bounds.Intersects(rect)) return true;
    // The rail's group list card (hover previews) floats beside the rail.
    if (owner->vertical && owner->hover_card_bounds.Intersects(rect)) return true;
    if (!owner->split_geometry.empty()) {
      const int band = owner->glance_main >= 0
          ? HeaderHeight(Host()) : owner->strip_height;
      if (gfx::Rect(0, 0, width(), band).Intersects(rect)) return true;
      for (const auto& region : owner->split_hit_regions)
        if (region.Intersects(rect)) return true;
      return (owner->vertical && gfx::Rect(0, owner->strip_height, RailWidth(Host()), height()).Intersects(rect)) ||
          (owner->height > owner->strip_height && owner->interactive_bounds.Intersects(rect));
    }
    // Below the strip the Island owns only what it draws there (the rail and
    // the open surface's own rectangle, which the palette's scrim makes the
    // whole window), so the page beside Find, the panel or the shield
    // popover stays clickable, as with shipping's separate overlay view. A
    // hidden or floating strip claims no band (HeaderHeight is 0); the rail
    // keeps its whole column.
    return gfx::Rect(0, 0, width(), HeaderHeight(Host())).Intersects(rect) ||
        (owner->vertical && gfx::Rect(0, 0, RailWidth(Host()), height()).Intersects(rect)) ||
        (owner->height > owner->strip_height && owner->interactive_bounds.Intersects(rect));
  }
  // Chromium anchors several bubbles (the crash-restore prompt among them) to
  // the app menu control, which the fork routes here (ToolbarProvider, below).
  // This view's own bounds grow well past the resting strip band — full
  // window height with vertical tabs or a split, 10000px while the panel is
  // open — so the default (the whole view) would place those bubbles off the
  // strip or off the window. Anchor to the resting band instead: the floating
  // pill's own frame when Auto-hide float is active, else the strip height,
  // clamped to what's actually drawn here.
  gfx::Rect GetAnchorBoundsInScreen() const override {
    auto* owner = GetOwner(const_cast<IslandView*>(this)->GetWebContents());
    if (!owner) return views::WebView::GetAnchorBoundsInScreen();
    gfx::Rect band = IslandFloating(owner) && !owner->float_frame.IsEmpty()
        ? owner->float_frame
        : gfx::Rect(0, 0, width(), std::min(height(), owner->strip_height));
    // A hidden (push Auto-hide) strip draws above the window, at a negative y.
    if (y() < 0) band = gfx::Rect(band.x(), -y(), band.width(), std::max(0, band.bottom() + y()));
    views::View::ConvertRectToScreen(this, &band);
    return band;
  }
};

// Key equivalents the Island's own renderer leaves unhandled (⌘D, ⌘L, ⌘R, …)
// must reach the window's accelerators and the macOS menu, as they do from a
// tab: BrowserView and Chromium's side-panel WebUI views redispatch through
// UnhandledKeyboardEventHandler; a views::WebView-created WebContents on its
// own drops them, so shortcuts died while the Island had focus. Reserved
// commands (⌘T, ⌘W) are dispatched before the first responder and were never
// affected. Stateless, so one process-wide instance serves every window.
// Blanc's own clipboard actions. Under --blanc-test they use an in-memory
// board, never the owner's pasteboard, which every app on the Mac shares.
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
std::u16string& TestClipboard() {
  static base::NoDestructor<std::u16string> text;
  return *text;
}
bool UsesTestClipboard() {
  return blanc::BlancTestLaunch();
}
// /invite under --blanc-test: no mail app is ever opened. A stand-in says
// whether one would answer, and the emails it would have opened are kept.
bool& InviteMailAppForTest() {
  static bool present = true;
  return present;
}
base::ListValue& InviteHandoffsForTest() {
  static base::NoDestructor<base::ListValue> opened;
  return *opened;
}
#endif
void WriteClipboardText(const std::u16string& text) {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (UsesTestClipboard()) { TestClipboard() = text; return; }
#endif
  ui::ScopedClipboardWriter writer(ui::ClipboardBuffer::kCopyPaste);
  writer.WriteText(text);
}
void ReadClipboardText(base::OnceCallback<void(std::u16string)> done) {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (UsesTestClipboard()) { std::move(done).Run(TestClipboard()); return; }
#endif
  ui::Clipboard::GetForCurrentThread()->ReadText(
      ui::ClipboardBuffer::kCopyPaste, std::nullopt, std::move(done));
}

// F19: the Island address input's menu, shipping's address-menu-model.js
// (items, order, enabled state) and address-menu.js (actions). Chromium's own
// editable-field menu stays for every other field.
struct AddressMenuItem {
  std::string id;  // Empty for a separator.
  std::u16string label;
  bool enabled = false;
};
std::vector<AddressMenuItem> AddressMenuItems(int edit_flags, const std::u16string& clipboard,
                                              bool clean_available) {
  const auto& l = blanc::menu::ForLocale(g_browser_process->GetApplicationLocale());
  const auto can = [&](int flag) { return (edit_flags & flag) != 0; };
  using F = blink::ContextMenuDataEditFlags;
  const bool paste = can(F::kCanPaste);
  return {
      {"undo", std::u16string(l.undo), can(F::kCanUndo)},
      {"redo", std::u16string(l.redo), can(F::kCanRedo)},
      {},
      {"cut", std::u16string(l.cut), can(F::kCanCut)},
      {"copy", std::u16string(l.copy), can(F::kCanCopy)},
      // Cleans the field's visible text, not the tab's address, as shipping.
      {"copy-clean-link", std::u16string(l.copy_clean_link), clean_available},
      {"paste", std::u16string(l.paste), paste},
      {"paste-and-go", std::u16string(l.paste_and_go),
       paste && !base::TrimWhitespace(clipboard, base::TRIM_ALL).empty()},
      {"delete", std::u16string(l.delete_text), can(F::kCanDelete)},
      {},
      {"select-all", std::u16string(l.select_all), can(F::kCanSelectAll)},
  };
}
// Edits act on the Island's own document, never whatever page has focus.
void RunAddressMenuCommand(content::WebContents* host, std::string_view id,
                           const std::optional<std::string>& cleaned) {
  if (!host) return;
  if (id == "undo") host->Undo();
  else if (id == "redo") host->Redo();
  else if (id == "cut") host->Cut();
  else if (id == "copy") host->Copy();
  else if (id == "paste") host->Paste();
  else if (id == "delete") host->Delete();
  else if (id == "select-all") host->SelectAll();
  else if (id == "copy-clean-link") {
    if (cleaned) WriteClipboardText(base::UTF8ToUTF16(*cleaned));
  } else if (id == "paste-and-go") {
    ReadClipboardText(base::BindOnce([](base::WeakPtr<content::WebContents> host, std::u16string text) {
      const std::u16string trimmed(base::TrimWhitespace(text, base::TRIM_ALL));
      if (!host || trimmed.empty()) return;
      std::string json;
      if (!base::JSONWriter::Write(base::Value(trimmed), &json)) return;
      // Shipping's pasteAndGo: the active tab goes to the text as typed, and
      // the Island closes.
      host->GetPrimaryMainFrame()->ExecuteJavaScript(
          u"window.BlancPrototypeHost?.pasteAndGo(" + base::UTF8ToUTF16(json) + u")",
          base::NullCallback());
    }, host->GetWeakPtr()));
  }
}
std::optional<std::string> CleanedFromRead(const base::Value& read) {
  const auto* dict = read.GetIfDict();
  const auto* clean = dict ? dict->FindString("clean") : nullptr;
  if (!clean) return std::nullopt;
  return *clean;
}

class AddressMenu : public ui::SimpleMenuModel::Delegate {
 public:
  AddressMenu(content::WebContents* host, std::vector<AddressMenuItem> items,
              std::optional<std::string> cleaned)
      : host_(host->GetWeakPtr()), items_(std::move(items)), cleaned_(std::move(cleaned)) {
    for (size_t i = 0; i < items_.size(); ++i) {
      if (items_[i].id.empty()) model_.AddSeparator(ui::NORMAL_SEPARATOR);
      else model_.AddItem(static_cast<int>(i), items_[i].label);
    }
    adapter_ = std::make_unique<views::MenuModelAdapter>(&model_);
    runner_ = std::make_unique<views::MenuRunner>(adapter_->CreateMenu(),
                                                  views::MenuRunner::CONTEXT_MENU);
  }
  void Show(views::Widget* widget, const gfx::Point& at, ui::mojom::MenuSourceType source) {
    runner_->RunMenuAt(widget, nullptr, gfx::Rect(at, gfx::Size()),
                       views::MenuAnchorPosition::kTopLeft, source);
  }
  bool IsCommandIdEnabled(int command) const override {
    return command >= 0 && static_cast<size_t>(command) < items_.size() && items_[command].enabled;
  }
  bool GetAcceleratorForCommandId(int command, ui::Accelerator* accelerator) const override {
    if (command < 0 || static_cast<size_t>(command) >= items_.size()) return false;
    const std::string& id = items_[command].id;
    const ui::KeyboardCode key = id == "undo" || id == "redo" ? ui::VKEY_Z : id == "cut" ? ui::VKEY_X
        : id == "copy" ? ui::VKEY_C : id == "paste" ? ui::VKEY_V : id == "select-all" ? ui::VKEY_A
        : ui::VKEY_UNKNOWN;
    if (key == ui::VKEY_UNKNOWN) return false;
    *accelerator = ui::Accelerator(key, ui::EF_PLATFORM_ACCELERATOR |
                                            (id == "redo" ? ui::EF_SHIFT_DOWN : ui::EF_NONE));
    return true;
  }
  void ExecuteCommand(int command, int) override {
    if (IsCommandIdEnabled(command)) RunAddressMenuCommand(host_.get(), items_[command].id, cleaned_);
  }

 private:
  base::WeakPtr<content::WebContents> host_;
  std::vector<AddressMenuItem> items_;
  std::optional<std::string> cleaned_;
  ui::SimpleMenuModel model_{this};
  std::unique_ptr<views::MenuModelAdapter> adapter_;
  std::unique_ptr<views::MenuRunner> runner_;
};
std::unique_ptr<AddressMenu>& OpenAddressMenu() {
  static base::NoDestructor<std::unique_ptr<AddressMenu>> menu;
  return *menu;
}
// The field's text and whether it cleans, read in the overlay. The same
// round-trip checks the click landed on the address input, as shipping's
// does; params give the point in the Island host's coordinates.
std::u16string AddressFieldRead(int x, int y) {
  return base::UTF8ToUTF16(base::StringPrintf(R"((() => {
    const input = document.getElementById('addressInput');
    if (!input) return null;
    const box = frameElement ? frameElement.getBoundingClientRect() : {left: 0, top: 0};
    const hit = document.elementFromPoint(%d - box.left, %d - box.top);
    if (!hit || (hit !== input && !input.contains(hit))) return null;
    return {value: input.value, clean: parent.BlancCleanLink?.cleanLink(input.value) ?? null};
  })())", x, y));
}
void ShowAddressMenu(content::RenderFrameHost& frame, const content::ContextMenuParams& params) {
  const auto frame_id = frame.GetGlobalId();
  const gfx::Point at(params.x, params.y);
  const int edit_flags = params.edit_flags;
  const auto source = params.source_type;
  frame.ExecuteJavaScript(AddressFieldRead(at.x(), at.y()), base::BindOnce(
      [](content::GlobalRenderFrameHostId frame_id, gfx::Point at, int edit_flags,
         ui::mojom::MenuSourceType source, base::Value read) {
        if (!read.is_dict() || !read.GetDict().FindString("value")) return;
        ReadClipboardText(base::BindOnce(
            [](content::GlobalRenderFrameHostId frame_id, gfx::Point at, int edit_flags,
               ui::mojom::MenuSourceType source, base::Value read, std::u16string clipboard) {
              // The awaits left room for the Island to close; check again.
              auto* frame = content::RenderFrameHost::FromID(frame_id);
              auto* host = frame ? content::WebContents::FromRenderFrameHost(frame) : nullptr;
              auto* owner = host ? GetOwner(host) : nullptr;
              if (!owner || !owner->view || !owner->view->GetWidget() || !frame->IsActive()) return;
              const auto cleaned = CleanedFromRead(read);
              auto& menu = OpenAddressMenu();
              menu = std::make_unique<AddressMenu>(
                  host, AddressMenuItems(edit_flags, clipboard, cleaned.has_value()), cleaned);
              gfx::Point screen = at;
              views::View::ConvertPointToScreen(owner->view, &screen);
              menu->Show(owner->view->GetWidget(), screen, source);
            }, frame_id, at, edit_flags, source, std::move(read)));
      }, frame_id, at, edit_flags, source));
}

class IslandDelegate : public content::WebContentsDelegate {
 public:
  // The address input's right-click gets Blanc's menu (F19); any other field
  // keeps Chromium's.
  bool HandleContextMenu(content::RenderFrameHost& frame,
                         const content::ContextMenuParams& params) override {
    if (!params.is_editable ||
        frame.GetLastCommittedURL() != GURL("chrome://blanc-prototype/overlay.html"))
      return false;
    ShowAddressMenu(frame, params);
    return true;
  }
  bool HandleKeyboardEvent(content::WebContents* source,
                           const input::NativeWebKeyboardEvent& event) override {
    auto* owner = GetOwner(source);
    if (!owner || !owner->view) return false;
    // The browser window's shortcuts, also when the Island has its own window.
    auto* browser_view = BrowserViewFor(owner);
    return handler_.HandleKeyboardEvent(
        event, browser_view ? browser_view->GetFocusManager() : owner->view->GetFocusManager());
  }

 private:
  views::UnhandledKeyboardEventHandler handler_;
};

IslandDelegate* GetIslandDelegate() {
  static base::NoDestructor<IslandDelegate> delegate;
  return delegate.get();
}

// Settings in the sheet (S1.7, owner 2026-11-03). The host draws shipping's
// scrim, card and close button; this view shows Chromium's chrome://settings
// over the card's body, in the window profile's regular profile.
views::WebView* SettingsSheetView(Owner* owner) {
  return owner ? static_cast<views::WebView*>(owner->settings_sheet.view()) : nullptr;
}
Owner* SettingsSheetOwner(content::WebContents* contents) {
  for (auto* owner : Owner::Live()) {
    auto* view = SettingsSheetView(owner);
    if (view && view->GetWebContents() == contents) return owner;
  }
  return nullptr;
}
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
// The frame picks its window buttons' ink from the band as it paints
// (WindowButtonBand). Windows' buttons have a layer of their own, so each
// repaints with the frame.
void RepaintWindowButtons(BrowserView* browser_view) {
  const auto repaint = [browser_view](auto&& self, views::View* view) -> void {
    if (view == browser_view) return;
    view->SchedulePaint();
    for (views::View* child : view->children()) self(self, child);
  };
  auto* non_client = browser_view->GetWidget()->non_client_view();
  if (!non_client || !non_client->frame_view()) return;
  repaint(repaint, non_client->frame_view());
#if BUILDFLAG(IS_LINUX)
  // A toolkit's button images are drawn again at layout.
  non_client->frame_view()->InvalidateLayout();
#endif
}
#endif
// The host ends the sheet; it asks native to remove the view in a later
// task, so a delegate callback never outlives its own contents.
void CloseSettingsSheet(Owner* owner) {
  if (owner && owner->view) owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.closeSheet()", base::NullCallback());
}
// The native Extensions button takes its ink from PrivateTabColors while a
// private tab is in front; nothing else redraws it as that changes.
void SyncExtensionsPrivacy(Owner* owner) {
  auto* browser_view = BrowserViewFor(owner);
  auto* container = browser_view && browser_view->toolbar()
      ? browser_view->toolbar()->extensions_container_for_testing() : nullptr;
  auto* button = container ? container->GetExtensionsButton() : nullptr;
  if (!button || !button->GetWidget()) return;
  const bool is_private = blanc::private_tabs::IsPrivateTab(
      owner->browser->GetTabStripModel()->GetActiveWebContents());
  if (owner->extensions_private == is_private) return;
  owner->extensions_private = is_private;
  button->OnThemeChanged();
}
views::WebView* OverlayGlanceView(Owner* owner) {
  return owner ? static_cast<views::WebView*>(owner->overlay_view.view()) : nullptr;
}
bool IsOverlayGlanceTab(content::WebContents* tab) {
  for (auto* owner : Owner::Live())
    if (auto* view = OverlayGlanceView(owner); tab && view && view->web_contents() == tab) return true;
  return false;
}
content::WebContents* TabById(TabStripModel* model, int id) {
  for (int i = 0; i < model->count(); ++i)
    if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == id) return model->GetWebContentsAt(i);
  return nullptr;
}
// A quiet tab, as the snapshot reports it: discarded, or not yet loaded since
// a restore. Observing such a tab's thumbnail would load it.
bool TabAsleep(content::WebContents* contents) {
  auto* lifecycle = resource_coordinator::TabLifecycleUnitExternal::FromWebContents(contents);
  return (lifecycle && lifecycle->GetTabState() == ::mojom::LifecycleUnitState::DISCARDED) ||
      (!contents->GetPrimaryMainFrame()->IsRenderFrameLive() && contents->GetController().NeedsReload());
}
// Rail hover previews: Chromium's thumbnail for a tab, never a private tab's.
ThumbnailTabHelper* ThumbnailHelperFor(content::WebContents* contents) {
  if (!contents || blanc::private_tabs::IsPrivateTab(contents)) return nullptr;
  auto* tab = tabs::TabInterface::MaybeGetFromContents(contents);
  return tab ? ThumbnailTabHelper::From(tab) : nullptr;
}
// Chromium keeps thumbnails as JPEG; the host gets one only as a data URL.
std::string ThumbnailDataUrl(const ThumbnailImage::CompressedThumbnailData& data) {
  if (!data || data->data.empty()) return std::string();
  return "data:image/jpeg;base64," + base::Base64Encode(data->data);
}
base::Value ThumbnailReply(const ThumbnailImage::CompressedThumbnailData& data) {
  const std::string url = ThumbnailDataUrl(data);
  return base::Value(base::DictValue().Set("image", url.empty() ? base::Value() : base::Value(url)));
}
// The Glance page sits where the host's card leaves its hole, with the
// card's page corners; nothing shows until the host has placed the card.
void PlaceOverlayGlance(Owner* owner) {
  auto* view = OverlayGlanceView(owner);
  if (!view || !owner->view) return;
  gfx::Rect bounds = owner->glance_page;
  bounds.Offset(owner->view->bounds().OffsetFromOrigin());
  view->SetBoundsRect(bounds);
  view->holder()->SetNativeViewCornerRadii(gfx::RoundedCornersF(8));
  view->SetVisible(owner->overlay_glance >= 0 && !owner->glance_page.IsEmpty());
}
// The page area a Glance over a split floats in, as the Glance layout
// reports it (Island-relative, below the Island's resting band).
base::Value OverlayGlanceArea(Owner* owner) {
  if (!owner || owner->overlay_glance < 0) return base::Value();
  auto* browser_view = BrowserViewFor(owner);
  auto* view = browser_view ? browser_view->multi_contents_view() : nullptr;
  auto* island = browser_view ? IslandViewIn(browser_view) : nullptr;
  if (!view || !island) return base::Value();
  gfx::Point origin;
  views::View::ConvertPointToTarget(view, browser_view, &origin);
  const int island_relative_origin_y = origin.y() - island->y();
  const int band = BaseHeaderHeight(browser_view) - island->y();
  return base::Value(base::DictValue().Set("x", origin.x()).Set("y", band).Set("width", view->width())
      .Set("height", island_relative_origin_y + view->height() - band).Set("islandY", island->y()));
}
// Where a Glance over a split sits among the views of the Island's parent:
// the split's pages, the Glance page, and the Island (which draws the card's
// frame and the corner tabs). For the acceptance adapter's stacking check.
base::Value OverlayGlanceStack(Owner* owner) {
  auto* overlay = OverlayGlanceView(owner);
  auto* browser_view = BrowserViewFor(owner);
  if (!overlay || !owner->view || !browser_view) return base::Value();
  auto* parent = BrowserViewFor(owner);
  auto index_in_parent = [&](views::View* view) {
    while (view && view->parent() != parent) view = view->parent();
    return view ? static_cast<int>(parent->GetIndexOf(view).value_or(-1)) : -1;
  };
  return base::Value(base::DictValue().Set("panes", index_in_parent(browser_view->multi_contents_view()))
      .Set("glance", index_in_parent(overlay)).Set("island", IslandStackIndex(parent, owner->view)));
}
void RefreshHostSoon(Owner* owner) {
  if (!owner || !owner->view) return;
  owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.refresh()", base::NullCallback());
}
// Ends a Glance over a split. Its tab goes back to being an ordinary
// background tab; nothing moves in the tab strip.
void EndOverlayGlance(Owner* owner, bool focus_active) {
  if (!owner || owner->overlay_glance < 0) return;
  owner->overlay_glance = -1;
  owner->overlay_panes.clear();
  owner->overlay_focused = false;
  if (owner->overlay_focus_listener) {
    if (auto* manager = PagesFocusManager(owner))
      manager->RemoveFocusChangeListener(owner->overlay_focus_listener.get());
    owner->overlay_focus_listener.reset();
  }
  owner->glance_page = gfx::Rect();
  owner->glance_ring.clear();
  if (auto* view = OverlayGlanceView(owner)) {
    owner->overlay_view.SetView(nullptr);
    view->SetWebContents(nullptr);
    view->parent()->RemoveChildViewT(view);
  }
  auto* active = owner->browser->GetTabStripModel()->GetActiveWebContents();
  if (focus_active && active) {
    ActivateBrowserWindow(owner);
    active->Focus();
  }
  if (auto* browser_view = BrowserViewFor(owner)) browser_view->multi_contents_view()->InvalidateLayout();
  RefreshHostSoon(owner);
}
// Opens `tab` in Glance over the visible split, or changes the page an open
// one shows. The tab must be an ordinary tab of this window, not on screen.
bool OpenOverlayGlance(Owner* owner, content::WebContents* tab) {
  auto* model = owner->browser->GetTabStripModel();
  const int index = model->GetIndexOfWebContents(tab);
  const int active = model->active_index();
  if (index == TabStripModel::kNoTab || active < 0 || index == active || model->GetSplitForTab(index) ||
      !model->GetSplitForTab(active) || tab->IsCrashed() || !owner->view) return false;
  auto* view = OverlayGlanceView(owner);
  if (!view) {
    auto* parent = BrowserViewFor(owner);
    auto created = std::make_unique<views::WebView>(owner->browser->GetProfile());
    // Under the Island, which draws the card's frame around the page.
    view = parent->AddChildViewAt(std::move(created),
        parent->GetIndexOf(owner->view).value_or(parent->children().size()));
    owner->overlay_view.SetView(view);
  }
  if (owner->overlay_glance < 0) {
    owner->overlay_panes.clear();
    const auto split = model->GetSplitForTab(active);
    for (int i = 0; i < model->count(); ++i)
      if (model->GetSplitForTab(i) == split)
        owner->overlay_panes.insert(sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id());
  }
  view->SetWebContents(tab);
  owner->overlay_glance = sessions::SessionTabHelper::IdForTab(tab).id();
  if (!owner->overlay_focus_listener && PagesFocusManager(owner)) {
    owner->overlay_focus_listener = std::make_unique<OverlayFocusListener>(owner);
    PagesFocusManager(owner)->AddFocusChangeListener(owner->overlay_focus_listener.get());
  }
  PlaceOverlayGlance(owner);
  RefreshHostSoon(owner);
  return true;
}
views::FocusManager* PagesFocusManager(Owner* owner) {
  auto* browser_view = owner ? BrowserViewFor(owner) : nullptr;
  return browser_view ? browser_view->GetFocusManager() : nullptr;
}
void OverlayFocusListener::OnDidChangeFocus(views::View*, views::View* now) {
  auto* overlay = OverlayGlanceView(owner_);
  auto* browser_view = BrowserViewFor(owner_);
  bool focused = owner_->overlay_focused;
  if (now && overlay && (now == overlay || overlay->Contains(now))) focused = true;
  else if (now && browser_view && browser_view->multi_contents_view()->Contains(now)) focused = false;
  if (focused == owner_->overlay_focused) return;
  owner_->overlay_focused = focused;
  owner_->SyncActive();
  RefreshHostSoon(owner_);
}
// Ends a Glance: the pair stops being a split, the reference tab goes back to
// where it came from, and `activate` (if live) becomes the current tab.
void EndGlance(Owner* owner, content::WebContents* activate) {
  auto* model = owner->browser->GetTabStripModel();
  content::WebContents* reference = nullptr;
  for (int i = 0; i < model->count(); ++i)
    if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == owner->glance_reference)
      reference = model->GetWebContentsAt(i);
  owner->glance_main = owner->glance_reference = -1;
  owner->glance_page = gfx::Rect();
  owner->glance_ring.clear();
  owner->split_geometry.clear();
  owner->split_hit_regions.clear();
  const int index = reference ? model->GetIndexOfWebContents(reference) : TabStripModel::kNoTab;
  if (index == TabStripModel::kNoTab) return;
  if (const auto split = model->GetSplitForTab(index)) model->RemoveSplit(*split);
  if (owner->glance_origin_index >= 0) {
    if (TabPinned(model, model->GetIndexOfWebContents(reference)) != owner->glance_origin_pinned)
      SetPinnedTab(model, model->GetIndexOfWebContents(reference), owner->glance_origin_pinned);
    const int now = model->GetIndexOfWebContents(reference);
    if (model->GetTabGroupForTab(now) != owner->glance_origin_group) {
      if (owner->glance_origin_group && model->group_model()->ContainsTabGroup(*owner->glance_origin_group))
        AddToPinnedGroup(model, {now}, *owner->glance_origin_group);
      else
        RemovePinnedGroup(model, {now});
    }
    model->MoveWebContentsAt(model->GetIndexOfWebContents(reference),
                             std::min(owner->glance_origin_index, model->count() - 1), false);
    owner->glance_origin_index = -1;
  }
  if (activate) {
    const int target = model->GetIndexOfWebContents(activate);
    if (target != TabStripModel::kNoTab) model->ActivateTabAt(target);
  }
}
// Making room for set-aside Spaces (shipping's makeRoomForSpaces): at most six
// stay set aside, at most two keep loaded tabs and at most 16 tabs stay loaded.
// Anything with unsaved work is left alone; it stays and still counts.
constexpr size_t kMaxSetAside = 6;
constexpr size_t kMaxLoadedSetAside = 2;
constexpr int kMaxLoadedTabs = 16;
// What a live page is doing that a Space mustn't interrupt or lose: the page's
// own capture of a camera, microphone, screen or window, or anyone capturing
// the page. IsBeingCaptured() alone counts only the second.
bool TabIsCapturing(content::WebContents* tab) {
  auto indicator = MediaCaptureDevicesDispatcher::GetInstance()->GetMediaStreamCaptureIndicator();
  return tab->IsBeingCaptured() || indicator->IsCapturingUserMedia(tab) ||
      indicator->IsCapturingTab(tab) || indicator->IsCapturingWindow(tab) ||
      indicator->IsCapturingDisplay(tab) || indicator->IsBeingMirrored(tab);
}
bool HasBeforeUnloadHandler(content::WebContents* tab) {
  bool found = false;
  tab->GetPrimaryMainFrame()->ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
    found |= frame->GetSuddenTerminationDisablerState(
        blink::mojom::SuddenTerminationDisablerType::kBeforeUnloadHandler);
  });
  return found;
}
bool DiscardPage(content::WebContents* tab, bool explicit_quiet = false) {
  auto page = performance_manager::PerformanceManager::GetPrimaryPageNodeForWebContents(tab);
  auto* helper = performance_manager::policies::PageDiscardingHelper::GetFromGraph(
      performance_manager::PerformanceManager::GetGraph());
  return page && helper && helper->ImmediatelyDiscardMultiplePages({page.get()},
      explicit_quiet ? performance_manager::policies::DiscardEligibilityPolicy::DiscardReason::EXTERNAL :
          performance_manager::policies::DiscardEligibilityPolicy::DiscardReason::PROACTIVE, true);
}
// A set-aside page has no one to show anything to, so it may not open a window
// or start a download. Dialogs and permission prompts fall to the defaults,
// which refuse. It can still close itself or navigate where it is.
class HeldTabDelegate : public content::WebContentsDelegate {
 public:
  explicit HeldTabDelegate(content::WebContentsDelegate* window) : window_(window) {}
  bool IsWebContentsCreationOverridden(content::RenderFrameHost*, content::SiteInstance*,
                                       content::mojom::WindowContainerType, const GURL&,
                                       const std::string&, const GURL&) override {
    return true;
  }
  void CanDownload(const GURL&, const std::string&, base::OnceCallback<void(bool)> callback) override {
    std::move(callback).Run(false);
  }
  content::WebContents* OpenURLFromTab(content::WebContents* source, const content::OpenURLParams& params,
      base::OnceCallback<void(content::NavigationHandle&)> navigation_handle_callback) override {
    return params.disposition == WindowOpenDisposition::kCurrentTab
        ? window_->OpenURLFromTab(source, params, std::move(navigation_handle_callback)) : nullptr;
  }
  void CloseContents(content::WebContents* source) override { window_->CloseContents(source); }
  void BeforeUnloadFired(content::WebContents* source, bool proceed, bool* proceed_to_fire_unload) override {
    window_->BeforeUnloadFired(source, proceed, proceed_to_fire_unload);
  }

 private:
  // The window's delegate goes before its strip tells the hold to let go.
  raw_ptr<content::WebContentsDelegate, DisableDanglingPtrDetection> window_;
};
struct HeldPageMark : public base::SupportsUserData::Data {};
struct HeldTab {
  tabs::TabHandle handle;
  bool pinned = false;
  int id = -1;
  // Stops window.print(), which would wait on a dialog no one can see with the
  // page frozen until the Space returns.
  std::unique_ptr<tabs::ScopedTabModalUI> no_modal_ui;
};
struct HeldSpace { std::string name; std::vector<HeldTab> tabs; base::DictValue record; };
struct HeldClosedTab { int window_id; HeldTab tab; };
// Set-aside Spaces (F41, owner 2026-11-06). Chromium's rule is that a tab has a
// window: without one, a tab feature woken by anything a live page does, even
// history.pushState, dereferences null. So the pages of a Space that isn't
// showing live as ordinary background tabs in one window per profile that is
// never shown. It is a popup so nothing opens into it, it gets no Island and
// isn't restored. Its active tab is a blank anchor, which keeps every held page
// a hidden, inactive tab and the strip from emptying. Pages move with their
// WebContents because a tab's window type may never change. Held pages outlive
// every ordinary window and end when Blanc quits (owner, 2026-11-06).
class SpaceHold : public base::SupportsUserData::Data, public TabStripModelObserver {
 public:
  static SpaceHold* Get(Profile* profile) {
    return static_cast<SpaceHold*>(profile->GetUserData(&kKey));
  }
  // Opens the window the first time, or null while the profile can't have one.
  static SpaceHold* Open(Profile* profile, const gfx::Rect& bounds) {
    if (!Get(profile)) profile->SetUserData(&kKey, std::make_unique<SpaceHold>());
    auto* hold = Get(profile);
    if (hold->window_) return hold;
    if (GetBrowserWindowCreationStatusForProfile(*profile) != BrowserWindowInterface::CreationStatus::kOk)
      return nullptr;
    BrowserWindowCreateParams params(BrowserWindowInterface::TYPE_POPUP, profile, false);
    params.omit_from_session_restore = true;
    params.should_trigger_session_restore = false;
    params.initial_bounds = bounds;
    hold->window_ = CreateBlancWindow(std::move(params));
#if BUILDFLAG(IS_MAC)
    blanc::KeepWindowOutOfMenus(hold->window_->GetWindow()->GetNativeWindow());
#endif
    auto* anchor = chrome::AddAndReturnTabAt(hold->window_, GURL(kHoldAnchorUrl), -1, true);
    hold->delegate_ = std::make_unique<HeldTabDelegate>(anchor->GetDelegate());
    hold->window_->GetTabStripModel()->AddObserver(hold);
    return hold;
  }
  bool IsWindow(const BrowserWindowInterface* window) const { return window_ && window_ == window; }
  TabStripModel* strip() { return window_->GetTabStripModel(); }
  BrowserWindowInterface* window() { return window_; }
  // Oldest first.
  std::vector<HeldSpace>& spaces() { return spaces_; }
  HeldSpace* Find(std::string_view name) {
    auto found = std::ranges::find(spaces_, name, &HeldSpace::name);
    return found == spaces_.end() ? nullptr : &*found;
  }
  // A page still in the hold: null once it has closed itself, or if an
  // extension moved its tab out by id.
  content::WebContents* Contents(const HeldTab& tab) {
    auto* interface = tab.handle.Get();
    return interface && interface->GetBrowserWindowInterface() == window_ ? interface->GetContents() : nullptr;
  }
  // Moves a page in from `model`, in one step: a page is never without a window.
  HeldTab Take(TabStripModel* model, int index, bool pinned) {
    auto* page = model->GetWebContentsAt(index);
    const int id = sessions::SessionTabHelper::IdForTab(page).id();
    if (auto* dialogs = web_modal::WebContentsModalDialogManager::FromWebContents(page))
      dialogs->CloseAllDialogs();
    const int at = strip()->InsertWebContentsAt(strip()->count(),
        model->DetachWebContentsAtForInsertion(index), AddTabTypes::ADD_NONE);
    Mark(page);
    auto* tab = strip()->GetTabAtIndex(at);
    return {tab->GetHandle(), pinned, id, tab->ShowModalUI()};
  }
  // Gives a page back, for the caller to insert at once. Null if it has gone.
  std::unique_ptr<content::WebContents> Give(HeldTab& tab) {
    auto* page = Contents(tab);
    if (!page) return nullptr;
    tab.no_modal_ui.reset();
    ArchiveViewed::Get(page)->Set(base::Time::Now());
    page->RemoveUserData(blanc::kHeldPageKey);
    return strip()->DetachWebContentsAtForInsertion(strip()->GetIndexOfWebContents(page));
  }
  // Takes a whole Space out, in saved order, keeping a slot for a page that went.
  std::vector<std::unique_ptr<content::WebContents>> GiveSpace(std::string_view name,
                                                               std::vector<bool>* pinned = nullptr) {
    std::vector<std::unique_ptr<content::WebContents>> pages;
    auto* space = Find(name);
    if (!space) return pages;
    for (auto& tab : space->tabs) {
      pages.push_back(Give(tab));
      if (pinned) pinned->push_back(tab.pinned);
    }
    Drop(name);
    return pages;
  }
  void Drop(std::string_view name) {
    std::erase_if(spaces_, [&](const HeldSpace& space) { return space.name == name; });
  }
  // Ends a Space's pages. The caller has checked they hold no unsaved work.
  void Forget(std::string_view name) {
    if (auto* space = Find(name))
      for (const auto& tab : space->tabs)
        if (auto* page = Contents(tab)) strip()->DetachAndDeleteWebContentsAt(strip()->GetIndexOfWebContents(page));
    Drop(name);
  }
  bool HasClosed(int entry_id) {
    auto found = closed_.find(entry_id);
    return found != closed_.end() && Contents(found->second.tab);
  }
  void ForgetClosed(int entry_id) {
    auto found = closed_.find(entry_id);
    if (found == closed_.end()) return;
    found->second.tab.no_modal_ui.reset();
    if (auto* page = Contents(found->second.tab))
      strip()->DetachAndDeleteWebContentsAt(strip()->GetIndexOfWebContents(page));
    closed_.erase(entry_id);
  }
  void ClearClosed() {
    while (!closed_.empty()) ForgetClosed(closed_.begin()->first);
  }
  void TakeClosed(int entry_id, int window_id, TabStripModel* model, int index) {
    // Shipping's live recovery tier: one held page per window, 30 seconds.
    std::vector<int> previous;
    for (const auto& [id, held] : closed_) if (held.window_id == window_id) previous.push_back(id);
    for (int id : previous) ForgetClosed(id);
    auto held = Take(model, index, TabPinned(model, index));
    if (auto* page = Contents(held)) {page->WasHidden(); page->SetPageFrozen(true);}
    closed_.emplace(entry_id, HeldClosedTab{window_id, std::move(held)});
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
        base::BindOnce(&SpaceHold::ForgetClosed, weak_.GetWeakPtr(), entry_id), base::Seconds(30));
  }
  std::unique_ptr<content::WebContents> GiveClosed(int entry_id, bool* pinned) {
    auto found = closed_.find(entry_id);
    if (found == closed_.end()) return nullptr;
    *pinned = found->second.tab.pinned;
    auto page = Give(found->second.tab);
    closed_.erase(entry_id);
    return page;
  }
  base::ListValue ClosedRows() {
    base::ListValue rows;
    for (const auto& [id, held] : closed_) if (auto* page = Contents(held.tab))
      rows.Append(base::DictValue().Set("entryId", id).Set("sharedTabId", SharedTabId(page)).Set("held", true));
    return rows;
  }
  bool RemoveBlankSlot(std::string_view name) {
    auto* space = Find(name);
    if (!space || space->tabs.empty()) return true;
    if (space->tabs.size() != 1) return false;
    auto* page = Contents(space->tabs.front());
    if (page && (blanc::private_tabs::IsPrivateTab(page) ||
        (!IsRegularStartPage(page->GetLastCommittedURL()) && page->GetVisibleURL() != GURL("chrome://newtab/"))))
      return false;
    Forget(name);
    return true;
  }
  void OnTabStripModelChanged(TabStripModel*, const TabStripModelChange& change,
                              const TabStripSelectionChange&) override {
    // Discarding a held page swaps its contents and the window's delegate back.
    if (change.type() == TabStripModelChange::kReplaced) Mark(change.GetReplace()->new_contents);
    // A page leaving by any route is an ordinary page again.
    if (change.type() == TabStripModelChange::kRemoved) {
      for (const auto& removed : change.GetRemove()->contents) {
        removed.contents->RemoveUserData(blanc::kHeldPageKey);
        for (auto& space : spaces_)
          for (auto& tab : space.tabs)
            if (tab.handle.Get() == removed.tab) tab.no_modal_ui.reset();
        for (auto& [id, held] : closed_)
          if (held.tab.handle.Get() == removed.tab) held.tab.no_modal_ui.reset();
      }
    }
  }
  void OnTabStripModelDestroyed(TabStripModel*) override {
    window_ = nullptr;
    delegate_.reset();
    spaces_.clear();
    closed_.clear();
  }

 private:
  static constexpr int kKey = 0;
  void Mark(content::WebContents* page) {
    page->SetUserData(blanc::kHeldPageKey, std::make_unique<HeldPageMark>());
    page->SetDelegate(delegate_.get());
  }
  raw_ptr<BrowserWindowInterface> window_ = nullptr;
  std::unique_ptr<HeldTabDelegate> delegate_;
  std::vector<HeldSpace> spaces_;
  std::map<int, HeldClosedTab> closed_;
  base::WeakPtrFactory<SpaceHold> weak_{this};
};
// Spaces waiting for their new window's Island, by window session id: an
// `open` of Space `id`, or a `create` of a Space `name` with its `color` and
// `symbol` (in another profile, spaces_across_profiles.inc), and how to tell
// the window that asked: {ok, detail, error?, workspaceId?}.
struct PendingSpaceOpen {
  std::string kind, id, name, color, symbol;
  base::OnceCallback<void(base::DictValue)> done;
};
std::map<int, PendingSpaceOpen>& PendingSpaceOpens() {
  static base::NoDestructor<std::map<int, PendingSpaceOpen>> pending;
  return *pending;
}
void AbandonPendingSpaceOpen(int session_id) {
  const auto found = PendingSpaceOpens().find(session_id);
  if (found == PendingSpaceOpens().end()) return;
  auto done = std::move(found->second.done);
  PendingSpaceOpens().erase(found);
  // Not from inside the window's teardown.
  if (done) base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce(std::move(done),
      base::DictValue().Set("ok", false).Set("detail", "The new window closed before it opened the Space.")));
}
std::string& LastRoomPass() { static base::NoDestructor<std::string> outcome; return *outcome; }
// What makes a set-aside page worth more than the room it takes: it can't come
// back from its record as it is. A sandbox isn't in the record, and a discard
// would lose it.
bool HeldPageMustStay(content::WebContents* tab) {
  auto* media = blanc::quiet::MediaHistory::Get(tab);
  auto* permissions = permissions::PermissionRequestManager::FromWebContents(tab);
  return tab->IsCurrentlyAudible() || TabIsCapturing(tab) || HasBeforeUnloadHandler(tab) ||
      (media && media->used()) || (permissions && permissions->IsRequestInProgress()) ||
      HasInheritedSandbox(tab) || tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll);
}
bool OpenedAnotherPage(content::WebContents* tab) {
  bool found = false;
  GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* candidate) {
    auto* tabs = candidate->GetTabStripModel();
    for (int i = 0; i < tabs->count(); ++i) {
      auto* other = tabs->GetWebContentsAt(i);
      found |= other != tab && (other->GetFirstWebContentsInLiveOriginalOpenerChain() == tab ||
          (other->GetOpener() && content::WebContents::FromRenderFrameHost(other->GetOpener()) == tab));
    }
    return !found;
  });
  return found;
}
// Move to Space ▸ (F41, shipping's canMoveTabToSpace): never a private tab, the
// window's only tab, a quiet page or one a Space's record can't hold, and never
// a page using the camera or microphone, playing sound or holding a popup,
// since a Space set aside keeps its pages out of sight.
bool CanMoveTabToSpace(TabStripModel* model, int index, bool batch = false) {
  if (index < 0 || index >= model->count() || (!batch && model->count() < 2)) return false;
  auto* tab = model->GetWebContentsAt(index);
  return !blanc::private_tabs::IsPrivateTab(tab) && !tab->WasDiscarded() &&
      tab->GetLastCommittedURL().SchemeIsHTTPOrHTTPS() && !MainDocumentLoading(tab) &&
      !TabIsCapturing(tab) && !tab->IsCurrentlyAudible() && !OpenedAnotherPage(tab);
}
// In-memory moves do not serialize pages into a Space record.
bool CanPlaceBatchTab(TabStripModel* model, int index) {
  if (index < 0 || index >= model->count()) return false;
  auto* tab = model->GetWebContentsAt(index);
  return !blanc::private_tabs::IsPrivateTab(tab) && !TabIsCapturing(tab) &&
      !tab->IsCurrentlyAudible() && !OpenedAnotherPage(tab);
}
// Resolve every id before changing anything, in the window's order. A split
// is always one row, including requests naming only one of its panes.
std::vector<content::WebContents*> BatchPages(TabStripModel* model, const base::ListValue& ids) {
  std::set<int> wanted;
  for (const auto& id : ids) {
    if (!id.is_int() || !wanted.insert(id.GetInt()).second) return {};
  }
  if (wanted.empty()) return {};
  std::set<int> found;
  std::set<split_tabs::SplitTabId> splits;
  for (int i = 0; i < model->count(); ++i) {
    const int id = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id();
    if (!wanted.contains(id)) continue;
    found.insert(id);
    if (auto split = model->GetSplitForTab(i)) {
      if (!model->GetWebContentsAt(i)->GetUserData(kPersistentSplitKey)) return {};
      splits.insert(*split);
    }
  }
  if (found != wanted) return {};
  std::vector<content::WebContents*> pages;
  for (int i = 0; i < model->count(); ++i) {
    auto* page = model->GetWebContentsAt(i);
    const auto split = model->GetSplitForTab(i);
    if (wanted.contains(sessions::SessionTabHelper::IdForTab(page).id()) ||
        (split && splits.contains(*split))) pages.push_back(page);
  }
  return pages;
}
// Acceptance-only faults for a move's steps (shipping's arm-move-fault): each
// armed step fails once. Only the --blanc-test channel arms one.
std::map<std::string, std::string>& SpaceMoveFaults() {
  static base::NoDestructor<std::map<std::string, std::string>> faults;
  return *faults;
}
std::optional<std::string> TakeSpaceMoveFault(const std::string& step) {
  auto found = SpaceMoveFaults().find(step);
  if (found == SpaceMoveFaults().end()) return std::nullopt;
  auto error = found->second;
  SpaceMoveFaults().erase(found);
  return error;
}
// The record a Space holds once `url` joins it last, ungrouped and unpinned
// (shipping's appendTabToCapture). A Space saved empty is one Start Page,
// which the moved tab replaces (emptiedCapture); `replaced` says so.
std::optional<base::DictValue> SpaceRecordWithTab(const base::DictValue* base, const GURL& url, bool* replaced) {
  auto entry = base::DictValue().Set("url", url.spec()).Set("pinned", false).Set("group", -1);
  const auto* tabs = base ? base->FindList("tabs") : nullptr;
  *replaced = !tabs || (tabs->size() == 1 && (*tabs)[0].is_dict() &&
      (*tabs)[0].GetDict().FindString("url") && *(*tabs)[0].GetDict().FindString("url") == "chrome://newtab/");
  if (*replaced) {
    base::ListValue only; only.Append(std::move(entry));
    auto record = base::DictValue().Set("tabs", std::move(only)).Set("groups", base::ListValue()).Set("active", 0);
    return ValidSpace(record) ? std::optional(std::move(record)) : std::nullopt;
  }
  auto record = base->Clone();
  if (tabs->size() >= 500) return std::nullopt;
  record.FindList("tabs")->Append(std::move(entry));
  if (auto* ids = record.FindList("splitIds")) ids->Append(base::Value());
  return ValidSpace(record) ? std::optional(std::move(record)) : std::nullopt;
}
// Quiet Tabs' rules for a set-aside page: loaded, a web page, not muted and no
// opener family.
bool HeldTabCanQuiet(content::WebContents* tab) {
  if (!tab || tab->WasDiscarded() || tab->IsLoading() || tab->GetController().GetPendingEntry() ||
      tab->IsAudioMuted() || HeldPageMustStay(tab) ||
      !tab->GetLastCommittedURL().SchemeIsHTTPOrHTTPS() || tab->HasOpener() || tab->HasLiveOriginalOpenerChain() ||
      OpenedAnotherPage(tab))
    return false;
  bool blocked = false;
  tab->GetPrimaryMainFrame()->ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
    blocked |= !frame->IsRenderFrameLive();
  });
  return !blocked;
}
void ProbeHeldTabs(std::vector<base::WeakPtr<content::WebContents>> tabs, size_t next, bool dirty,
                   base::OnceCallback<void(bool)> done) {
  while (next < tabs.size() && !tabs[next]) ++next;
  if (dirty || next >= tabs.size()) { std::move(done).Run(dirty); return; }
  auto* tab = tabs[next].get();
  blanc::quiet::DirtyProbe::Run(tab, base::BindOnce(
      [](std::vector<base::WeakPtr<content::WebContents>> tabs, size_t next, base::OnceCallback<void(bool)> done,
         blanc::quiet::DirtyResult result) {
        ProbeHeldTabs(std::move(tabs), next + 1, !result.complete || result.dirty, std::move(done));
      }, std::move(tabs), next, std::move(done)));
}
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
struct HeldQuietTestPause { bool armed = false; base::OnceClosure continuation; };
HeldQuietTestPause& HeldQuietPause() {
  static base::NoDestructor<HeldQuietTestPause> state;
  return *state;
}
#endif
void QuietHeldTabs(std::vector<base::WeakPtr<content::WebContents>> plan, size_t next, int quieted);
void CompleteHeldQuiet(std::vector<base::WeakPtr<content::WebContents>> plan, size_t next, int quieted,
                       blanc::quiet::DirtyResult result) {
  auto* tab = plan[next].get();
  // The Space may have come back while the probe ran.
  if (tab && tab->GetUserData(blanc::kHeldPageKey) && result.complete && !result.dirty &&
      !result.deep_scrolled && HeldTabCanQuiet(tab) && DiscardPage(tab)) ++quieted;
  QuietHeldTabs(std::move(plan), next + 1, quieted);
}
void QuietHeldTabs(std::vector<base::WeakPtr<content::WebContents>> plan, size_t next, int quieted) {
  while (next < plan.size() && !plan[next]) ++next;
  if (next >= plan.size()) { LastRoomPass() = "done:" + base::NumberToString(quieted); return; }
  auto* tab = plan[next].get();
  blanc::quiet::DirtyProbe::Run(tab, base::BindOnce(
      [](std::vector<base::WeakPtr<content::WebContents>> plan, size_t next, int quieted,
         blanc::quiet::DirtyResult result) {
        auto complete = base::BindOnce(&CompleteHeldQuiet, std::move(plan), next, quieted, result);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
        if (std::exchange(HeldQuietPause().armed, false)) {
          HeldQuietPause().continuation = std::move(complete); return;
        }
#endif
        std::move(complete).Run();
      }, std::move(plan), next, quieted));
}
void QuietOverBudget(SpaceHold* hold) {
  PrefService* local = g_browser_process->local_state();
  if (!local->FindPreference("blanc.prototype.quiet_delay") ||
      local->GetString("blanc.prototype.quiet_delay") == "off") {
    LastRoomPass() = "quiet-tabs-off";
    return;
  }
  struct Loaded {
    size_t tabs = 0;
    std::vector<base::WeakPtr<content::WebContents>> quietable;
  };
  std::vector<Loaded> newest_first;
  const auto& spaces = hold->spaces();
  for (auto it = spaces.rbegin(); it != spaces.rend(); ++it) {
    Loaded space;
    for (const auto& held : it->tabs) {
      auto* tab = hold->Contents(held);
      if (!tab || tab->WasDiscarded()) continue;
      ++space.tabs;
      if (!held.pinned && HeldTabCanQuiet(tab)) space.quietable.push_back(tab->GetWeakPtr());
    }
    std::ranges::sort(space.quietable, {}, [](const auto& tab) { return tab->GetLastActiveTimeTicks(); });
    if (space.tabs) newest_first.push_back(std::move(space));
  }
  std::vector<base::WeakPtr<content::WebContents>> plan;
  int over = -kMaxLoadedTabs;
  for (size_t i = 0; i < newest_first.size(); ++i) {
    const auto& space = newest_first[i];
    if (i < kMaxLoadedSetAside) { over += space.tabs; continue; }
    for (const auto& tab : space.quietable) plan.push_back(tab);
    over += space.tabs - space.quietable.size();
  }
  for (size_t i = std::min(newest_first.size(), kMaxLoadedSetAside); i-- > 0 && over > 0;) {
    for (const auto& tab : newest_first[i].quietable) {
      if (over <= 0) break;
      plan.push_back(tab);
      --over;
    }
  }
  QuietHeldTabs(std::move(plan), 0, 0);
}
// A quieted page has nothing running to probe.
std::vector<base::WeakPtr<content::WebContents>> LoadedPages(SpaceHold* hold, const HeldSpace& space) {
  std::vector<base::WeakPtr<content::WebContents>> pages;
  for (const auto& held : space.tabs) {
    auto* tab = hold->Contents(held);
    if (tab && !tab->WasDiscarded()) pages.push_back(tab->GetWeakPtr());
  }
  return pages;
}
// Re-checks that `name`'s held pages are still exactly `probed`, in the same
// order, none newly protected: the invariant every step between the probe
// and actually letting a page go must hold, since each step is another trip
// through the event loop the Space can change during. False means something
// did; the caller must not destroy anything and should retry later instead.
void MakeRoomForSpaces(base::WeakPtr<Profile> profile, std::set<std::string> skipped);
bool HeldSpaceUnchanged(SpaceHold* hold, const std::string& name,
                        const std::vector<base::WeakPtr<content::WebContents>>& probed) {
  auto* space = hold->Find(name);
  if (!space) return false;
  auto now = LoadedPages(hold, *space);
  if (now.size() != probed.size()) return false;
  for (size_t i = 0; i < now.size(); ++i)
    if (now[i].get() != probed[i].get() || HeldPageMustStay(now[i].get())) return false;
  return true;
}
// Lets `name` go: its own saved record is refreshed from what its held pages
// actually show first, so a page that merely navigated while set aside is
// found at its current address next time, not the one it had when the Space
// was first set aside. A refresh that can't be trusted (the record's shape
// doesn't match the held pages 1:1) is skipped rather than guessed at; the
// Space is still let go, since nothing destroys live state either way.
void ForgetWithFreshRecord(base::WeakPtr<Profile> profile, std::set<std::string> skipped,
                           std::string name, std::vector<base::WeakPtr<content::WebContents>> probed) {
  auto* hold = profile ? SpaceHold::Get(profile.get()) : nullptr;
  if (!hold) return;
  if (!HeldSpaceUnchanged(hold, name, probed)) { skipped.insert(name); MakeRoomForSpaces(profile, std::move(skipped)); return; }
  SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
      base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "spaceRecord", name, base::DictValue()),
      base::BindOnce([](base::WeakPtr<Profile> profile, std::set<std::string> skipped, std::string name,
                        std::vector<base::WeakPtr<content::WebContents>> probed, base::DictValue read) {
        auto* hold = profile ? SpaceHold::Get(profile.get()) : nullptr;
        if (!hold) return;
        if (!HeldSpaceUnchanged(hold, name, probed)) { skipped.insert(name); MakeRoomForSpaces(profile, std::move(skipped)); return; }
        const auto* record = read.FindDict("record");
        const auto* tabs = record ? record->FindList("tabs") : nullptr;
        if (!tabs || tabs->size() != probed.size()) {
          // Shape mismatch (a stale or unreadable record): nothing to refresh
          // safely. Let the Space go as it was last saved, rather than block
          // the room budget on a record this pass can't trust.
          hold->Forget(name);
          MakeRoomForSpaces(profile, std::move(skipped));
          return;
        }
        auto next = record->Clone();
        auto* next_tabs = next.FindList("tabs");
        for (size_t i = 0; i < probed.size(); ++i)
          (*next_tabs)[i].GetDict().Set("url", probed[i]->GetLastCommittedURL().spec());
        if (!ValidSpace(next)) { hold->Forget(name); MakeRoomForSpaces(profile, std::move(skipped)); return; }
        SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
            base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "previewSpaceSave", name, std::move(next)),
            base::BindOnce([](base::WeakPtr<Profile> profile, std::set<std::string> skipped, std::string name,
                              std::vector<base::WeakPtr<content::WebContents>> probed, base::DictValue written) {
              auto* hold = profile ? SpaceHold::Get(profile.get()) : nullptr;
              if (!hold) return;
              // A write failure leaves the prior (stale but valid) record on
              // disk; letting the Space go is still correct either way, just
              // not fresher when the write didn't land.
              if (HeldSpaceUnchanged(hold, name, probed)) hold->Forget(name);
              else skipped.insert(name);
              MakeRoomForSpaces(profile, std::move(skipped));
            }, profile, std::move(skipped), name, probed));
      }, profile, std::move(skipped), name, probed));
}
void MakeRoomForSpaces(base::WeakPtr<Profile> profile, std::set<std::string> skipped) {
  auto* hold = profile ? SpaceHold::Get(profile.get()) : nullptr;
  if (!hold) return;
  // Offline, a page let go now couldn't load again.
  if (net::NetworkChangeNotifier::IsOffline()) { LastRoomPass() = "offline"; return; }
  const auto& spaces = hold->spaces();
  const HeldSpace* next = nullptr;
  if (spaces.size() > kMaxSetAside + skipped.size())
    for (const auto& space : spaces) if (!skipped.contains(space.name)) { next = &space; break; }
  if (!next) { QuietOverBudget(hold); return; }
  auto pages = LoadedPages(hold, *next);
  const bool busy = std::ranges::any_of(pages, [](const auto& tab) { return HeldPageMustStay(tab.get()); });
  ProbeHeldTabs(pages, 0, busy, base::BindOnce(
      [](base::WeakPtr<Profile> profile, std::set<std::string> skipped, std::string name,
         std::vector<base::WeakPtr<content::WebContents>> probed, bool dirty) {
        auto* hold = profile ? SpaceHold::Get(profile.get()) : nullptr;
        if (!hold) return;
        // The probe took time: the Space may have come back and gone again, or
        // a page may have started something.
        if (dirty || !HeldSpaceUnchanged(hold, name, probed)) { skipped.insert(name); MakeRoomForSpaces(profile, std::move(skipped)); return; }
        ForgetWithFreshRecord(profile, std::move(skipped), name, std::move(probed));
      }, profile, std::move(skipped), next->name, pages));
}
// Puts a page from the hold into a visible window.
void ShowHeldPage(BrowserWindowInterface* browser, std::unique_ptr<content::WebContents> page,
                  int add_types, bool pinned) {
  auto* contents = page.get();
  auto* model = browser->GetTabStripModel();
  const int at = model->InsertWebContentsAt(model->count(), std::move(page), add_types);
  if (pinned) SetPinnedTab(model, at, true);
  if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
    service->TabRestored(contents, pinned);
}
void EndGlanceSoon(Owner* owner, int next_reference) {
  base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce([](Owner* candidate, int next) {
    if (!Owner::Live().contains(candidate) || candidate->glance_main < 0) return;
    if (next < 0) { EndGlance(candidate, nullptr); return; }
    auto* model = candidate->browser->GetTabStripModel();
    content::WebContents* main = nullptr;
    for (int i = 0; i < model->count(); ++i)
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == candidate->glance_main)
        main = model->GetWebContentsAt(i);
    EndGlance(candidate, main);
    candidate->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
        u"window.BlancPrototypeHost?.api.setGlanceTab('" + base::NumberToString16(next) + u"')", base::NullCallback());
  }, owner, next_reference));
}
// The sheet shows chrome://settings, Blanc's sections inside Chromium's
// (S1.7, owner): shipping's General opens at the top, Blocking on Privacy
// and security.
bool InSettingsSheet(const GURL& url) {
  return url.SchemeIs(content::kChromeUIScheme) && url.host() == "settings";
}
// Sections shipping's Settings opens, and Chromium's own pages, by name.
std::optional<GURL> SettingsSheetURL(std::string_view section) {
  if (section == "sync-pair") return GURL("chrome://settings/sync#pair");
  // A Settings address a tab was about to load (UtilityPageGate) opens the
  // sheet at that same page.
  if (section.starts_with("chrome://settings/")) {
    const GURL url{std::string(section)};
    if (url.is_valid() && InSettingsSheet(url)) return url;
    return std::nullopt;
  }
  if (section.empty() || section == "general") return GURL("chrome://settings/");
  static constexpr std::pair<std::string_view, std::string_view> kSections[] = {
      {"blocking", "privacy"}, {"search", "search"}, {"sync", "sync"},
      {"appearance", "appearance"}, {"privacy", "privacy"}, {"security", "security"},
      {"content", "content"}, {"clearBrowserData", "clearBrowserData"},
      {"downloads", "downloads"}, {"languages", "languages"},
      {"defaultBrowser", "defaultBrowser"}, {"help", "help"},
      // Chromium's profiles (S2, V18).
      {"profiles", "people"}, {"people", "people"}};
  for (const auto& [name, path] : kSections)
    if (name == section) return GURL("chrome://settings/" + std::string(path));
  return std::nullopt;
}
// Anything settings opens outside itself becomes an ordinary tab, and the
// sheet ends, as shipping's sheet links open real tabs.
void OpenFromSettingsSheet(Owner* owner, const GURL& url) {
  if (!owner || !url.is_valid()) return;
  // The tour and preview notice open in a regular window: a private Start
  // Page shows neither.
  Profile* profile = owner->browser->GetProfile();
  NavigateParams params = IsRegularStartPage(url) && profile->IsOffTheRecord()
      ? NavigateParams(profile->GetOriginalProfile(), url, ui::PAGE_TRANSITION_LINK)
      : NavigateParams(owner->browser.get(), url, ui::PAGE_TRANSITION_LINK);
  params.disposition = WindowOpenDisposition::kNewForegroundTab;
  Navigate(&params);
  CloseSettingsSheet(owner);
}
class SettingsSheetDelegate : public content::WebContentsDelegate {
 public:
  // The embedded Settings sheet has no tab delegate. Let the profile editor
  // open the platform image chooser and keep other requests cancelled.
  void RunFileChooser(content::RenderFrameHost* frame,
                      scoped_refptr<content::FileSelectListener> listener,
                      const blink::mojom::FileChooserParams& params) override {
    auto* contents = content::WebContents::FromRenderFrameHost(frame);
    if (!contents || frame != contents->GetPrimaryMainFrame() ||
        !SettingsSheetOwner(contents) ||
        !InSettingsSheet(frame->GetLastCommittedURL()) ||
        frame->GetLastCommittedURL().path() != "/manageProfile" ||
        params.mode != blink::mojom::FileChooserParams::Mode::kOpen) {
      listener->FileSelectionCanceled();
      return;
    }
    FileSelectHelper::RunFileChooser(frame, std::move(listener), params);
  }

  bool HandleKeyboardEvent(content::WebContents* source,
                           const input::NativeWebKeyboardEvent& event) override {
    auto* owner = SettingsSheetOwner(source);
    if (!owner) return false;
    // Escape the page didn't use (a settings dialog takes its own) ends the
    // sheet, as shipping's does.
    if (event.GetType() == blink::WebInputEvent::Type::kRawKeyDown &&
        event.windows_key_code == ui::VKEY_ESCAPE &&
        !(event.GetModifiers() & blink::WebInputEvent::kKeyModifiers)) {
      CloseSettingsSheet(owner);
      return true;
    }
    auto* browser_view = owner->view ? BrowserViewFor(owner) : nullptr;
    return browser_view && handler_.HandleKeyboardEvent(event, browser_view->GetFocusManager());
  }
  content::WebContents* OpenURLFromTab(
      content::WebContents* source, const content::OpenURLParams& params,
      base::OnceCallback<void(content::NavigationHandle&)> navigation_handle_callback) override {
    if (params.disposition == WindowOpenDisposition::kCurrentTab && InSettingsSheet(params.url)) {
      source->GetController().LoadURLWithParams(content::NavigationController::LoadURLParams(params));
      return source;
    }
    OpenFromSettingsSheet(SettingsSheetOwner(source), params.url);
    return nullptr;
  }
  content::WebContents* AddNewContents(
      content::WebContents* source, std::unique_ptr<content::WebContents> new_contents,
      const GURL& target_url, WindowOpenDisposition, const blink::mojom::WindowFeatures&,
      bool, bool*) override {
    OpenFromSettingsSheet(SettingsSheetOwner(source), target_url);
    return nullptr;
  }

 private:
  views::UnhandledKeyboardEventHandler handler_;
};
SettingsSheetDelegate* GetSettingsSheetDelegate() {
  static base::NoDestructor<SettingsSheetDelegate> delegate;
  return delegate.get();
}
void PlaceSettingsSheet(Owner* owner, const gfx::Rect& in_island) {
  auto* view = SettingsSheetView(owner);
  if (!view || !owner->view) return;
  gfx::Rect bounds = in_island;
  bounds.Offset(owner->view->bounds().OffsetFromOrigin());
  view->SetBoundsRect(bounds);
  // The card's bottom corners; its top band (the close button) is the host's.
  view->holder()->SetNativeViewCornerRadii(gfx::RoundedCornersF(0, 0, 19, 19));
}
void NotifyStartSheet(Owner* owner, bool visible) {
  auto* tab = owner->browser->GetTabStripModel()->GetActiveWebContents();
  if (!tab || tab->GetLastCommittedURL().host() != "blanc-prototype" ||
      tab->GetLastCommittedURL().path() != "/pages/newtab.html") return;
  tab->GetPrimaryMainFrame()->ExecuteJavaScript(
      visible ? u"window.blancUtilitySheetVisibility?.(true)" : u"window.blancUtilitySheetVisibility?.(false)", base::NullCallback());
}
// Whatever holds the Island: the browser view, or with Liquid Glass the
// Island's own window, which sits above the browser window. A page drawn on
// one of the Island's surfaces joins it, or the surface covers the page.
views::View* IslandHolder(Owner* owner) {
  return owner && owner->view ? owner->view->parent() : nullptr;
}
void ShowSettingsSheet(Owner* owner, const GURL& url, const gfx::Rect& in_island) {
  // The Island draws the card; its window takes the card's clicks and keys.
  auto* parent = IslandHolder(owner);
  if (!parent) return;
  auto* view = SettingsSheetView(owner);
  // A sheet opened before the Island moved windows follows it.
  if (view && view->parent() != parent)
    parent->AddChildView(view->parent()->RemoveChildViewT(view));
  if (!view) {
    auto created = std::make_unique<views::WebView>(owner->browser->GetProfile()->GetOriginalProfile());
    created->SetID(kSettingsSheetViewId);
    view = parent->AddChildView(std::move(created));
    owner->settings_sheet.SetView(view);
    auto* contents = view->GetWebContents();
    contents->SetDelegate(GetSettingsSheetDelegate());
    // chrome://settings expects a tab's autofill and password clients, as
    // Chromium's SimpleWebViewDialog gives its own web view.
    autofill::ChromeAutofillClient::CreateForWebContents(contents);
    ChromePasswordManagerClient::CreateForWebContents(contents);
    view->LoadInitialURL(url);
  } else {
    // Above the Island, which stays under the card.
    parent->ReorderChildView(view, parent->children().size());
    view->GetWebContents()->GetController().LoadURL(url, content::Referrer(),
        ui::PAGE_TRANSITION_AUTO_TOPLEVEL, std::string());
  }
  view->SetVisible(true);
  PlaceSettingsSheet(owner, in_island);
  ActivateIslandWindow(owner);
  view->RequestFocus();
  view->GetWebContents()->Focus();
  NotifyStartSheet(owner, true);
}
void HideSettingsSheet(Owner* owner) {
  auto* view = SettingsSheetView(owner);
  if (!view) return;
  owner->sync_capture_requested = false;
  if (auto* widget = owner->view->GetWidget()) widget->SetAllowScreenshots(true);
  owner->settings_sheet.SetView(nullptr);
  view->parent()->RemoveChildViewT(view);
  NotifyStartSheet(owner, false);
}

// served.txt is the single allowlist for both serving modes.
bool IsAsset(const std::string& path) {
  return blanc::island_resources::IsServed(path);
}

// CSS zoom enlarges viewport units too, so a page's 100vh would overflow the
// window. Each positive vh, dvh or vw divides back out the page's zoom.
std::string UnzoomViewportUnits(const std::string& css) {
  const auto is_word = [](char c) { return base::IsAsciiAlpha(c) || base::IsAsciiDigit(c) || c == '-' || c == '_' || c == '#'; };
  std::string out;
  out.reserve(css.size());
  size_t i = 0;
  while (i < css.size()) {
    const bool starts_number = base::IsAsciiDigit(css[i]) && (i == 0 || (!is_word(css[i - 1]) && css[i - 1] != '.'));
    if (!starts_number) {
      out += css[i++];
      continue;
    }
    size_t end = i;
    while (end < css.size() && (base::IsAsciiDigit(css[end]) || css[end] == '.')) ++end;
    size_t unit = 0;
    for (const std::string_view candidate : {"dvh", "vh", "vw"}) {
      if (css.compare(end, candidate.size(), candidate) == 0) {
        unit = candidate.size();
        break;
      }
    }
    if (unit && (end + unit == css.size() || !is_word(css[end + unit]))) {
      base::StrAppend(&out, {"calc(", std::string_view(css).substr(i, end + unit - i), " / var(--blanc-page-zoom, 1))"});
      i = end + unit;
    } else {
      out.append(css, i, end - i);
      i = end;
    }
  }
  return out;
}

// The Start Page markup and pages.css are shared byte for byte with Android.
// Keep desktop onboarding and its artwork in the desktop bundle only.
scoped_refptr<base::RefCountedMemory> SurfaceStylesheet(
    scoped_refptr<base::RefCountedMemory> css,
    scoped_refptr<base::RefCountedMemory> onboarding,
    bool neutral,
    double zoom) {
  if (!css) return nullptr;
  std::string text(reinterpret_cast<const char*>(css->front()), css->size());
  if (onboarding) {
    text += "\n";
    text.append(reinterpret_cast<const char*>(onboarding->front()), onboarding->size());
  }
  if (zoom != 1.0) {
    text = UnzoomViewportUnits(text);
    // Mahjong and Blanc Canvas manage their own stage/canvas scaling.
    text += base::StringPrintf(
        "\n:root{zoom:%.3f;--blanc-page-zoom:%.3f}\n"
        ":root:has(body.mahjong-body),:root:has(body.paint-body){zoom:1;--blanc-page-zoom:1}\n", zoom, zoom);
  }
  // Only the wallpaper paint still reads the old Surface style.
  if (neutral) text += "\n:root{--blanc-surface-style:neutral}\n";
  return base::MakeRefCounted<base::RefCountedString>(std::move(text));
}

// Mahjong's files are shipping's, byte for byte, and its shared-deal links
// name shipping's address (blanc://mahjong/?deal=...). The page here lives at
// chrome://blanc-prototype/pages/mahjong.html, which shipping's parser refuses,
// so the served state script reads this page's address as shipping's.
scoped_refptr<base::RefCountedMemory> MahjongStateScript(scoped_refptr<base::RefCountedMemory> script) {
  if (!script) return nullptr;
  std::string text(reinterpret_cast<const char*>(script->front()), script->size());
  text += "\n;(() => { const S = window.MahjongState; if (!S) return; const parse = S.parseShareDeal;\n"
          "  const here = 'chrome://blanc-prototype/pages/mahjong.html';\n"
          "  S.parseShareDeal = (input) => { const href = input instanceof URL ? input.href : String(input);\n"
          "    return parse(href.startsWith(here) ? 'blanc://mahjong/' + href.slice(here.length) : href); }; })();\n";
  return base::MakeRefCounted<base::RefCountedString>(std::move(text));
}

// Shipping's Mahjong dock draws its icons with <use href="mahjong-icons.svg#…">.
// Chromium loads no external SVG document for <use> on its internal pages
// (each fails with net::ERR_FAILED), so the dock showed empty circles. The
// page served here carries the same sprite inline, in a hidden block at the
// top of its body, and points each <use> at it; the files stay shipping's.
scoped_refptr<base::RefCountedMemory> MahjongPage(scoped_refptr<base::RefCountedMemory> page,
                                                  scoped_refptr<base::RefCountedMemory> sprite) {
  if (!page || !sprite) return page;
  std::string html(reinterpret_cast<const char*>(page->front()), page->size());
  std::string svg(reinterpret_cast<const char*>(sprite->front()), sprite->size());
  if (const auto start = svg.find("<svg"); start != std::string::npos) svg.erase(0, start);
  static constexpr std::string_view kBody = "<body class=\"mahjong-body\">";
  const auto body = html.find(kBody);
  if (body == std::string::npos || svg.empty()) return page;
  html.insert(body + kBody.size(), "\n<div hidden>" + svg + "</div>");
  base::ReplaceSubstringsAfterOffset(&html, 0, "href=\"mahjong-icons.svg#", "href=\"#");
  return base::MakeRefCounted<base::RefCountedString>(std::move(html));
}

#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
scoped_refptr<base::RefCountedMemory> ReadAsset(base::FilePath root,
                                               std::string path) {
  std::string bytes;
  if (!IsAsset(path) ||
      !base::ReadFileToStringWithMaxSize(root.AppendASCII(path), &bytes,
                                        4 * 1024 * 1024)) {
    return nullptr;
  }
  return base::MakeRefCounted<base::RefCountedString>(std::move(bytes));
}
#endif

sessions::TabRestoreService* ClosedService(Profile* profile) {
  if (profile->IsOffTheRecord()) return nullptr;
  auto* service = TabRestoreServiceFactory::GetForProfile(profile);
  if (service) service->LoadTabsFromLastSession();
  return service;
}
bool RestoreHeldClosed(BrowserWindowInterface* browser, sessions::TabRestoreService* service, SessionID id) {
  auto* hold = SpaceHold::Get(browser->GetProfile());
  if (!hold || !hold->HasClosed(id.id())) return false;
  bool pinned = false;
  auto page = hold->GiveClosed(id.id(), &pinned);
  if (!page) return false;
  service->RemoveEntryById(id);
  page->RemoveUserData(kClosedBatchKey);
  ShowHeldPage(browser, std::move(page), AddTabTypes::ADD_ACTIVE, pinned);
  return true;
}

// Foreground activation can expand a restored group. Reapply only the saved
// collapsed flag to groups identified by returned tabs or their saved identity.
bool RestoreClosedGroupCollapsed(
    BrowserWindowInterface* browser,
    std::optional<bool> collapsed,
    std::optional<base::Uuid> saved_group_id,
    const std::vector<sessions::LiveTab*>& restored) {
  if (!collapsed) return false;
  auto* model = browser->GetTabStripModel();
  std::set<tab_groups::TabGroupId> groups;
  // Saved-group restoration can return no LiveTabs even after reopening the
  // group. Resolve its stable saved identity through the native context.
  if (saved_group_id) {
    if (auto id = BrowserLiveTabContext::From(browser)->GetGroupIdForSavedGroup(
            *saved_group_id)) groups.insert(*id);
  }
  for (auto* live : restored) {
    if (!live) continue;
    for (int i = 0; i < model->count(); ++i) {
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)) !=
          live->GetSessionID()) continue;
      if (auto group = model->GetTabGroupForTab(i)) groups.insert(*group);
    }
  }
  bool applied = false;
  for (const auto& id : groups) {
    const auto* group = model->group_model()->GetTabGroup(id);
    if (!group) continue;
    const auto* visual = group->visual_data();
    model->ChangeTabGroupVisuals(id, tab_groups::TabGroupVisualData(
        visual->title(), visual->color(), *collapsed));
    applied = true;
  }
  return applied;
}

std::optional<base::Uuid> ClosedSavedGroup(const sessions::tab_restore::Entry& entry) {
  if (entry.type != sessions::tab_restore::GROUP) return std::nullopt;
  return static_cast<const sessions::tab_restore::Group&>(entry).saved_group_id;
}

std::optional<bool> ClosedGroupCollapsed(const sessions::tab_restore::Entry& entry) {
  if (entry.type != sessions::tab_restore::GROUP) return std::nullopt;
  return static_cast<const sessions::tab_restore::Group&>(entry)
      .visual_data.is_collapsed();
}

std::optional<int> ClosedSplitFocus(const sessions::tab_restore::Entry& entry) {
  if (entry.type != sessions::tab_restore::SPLIT) return std::nullopt;
  const auto& tabs = static_cast<const sessions::tab_restore::Split&>(entry).tabs;
  if (tabs.size() != 2) return std::nullopt;
  int focused = -1;
  for (int i = 0; i < 2; ++i) {
    const auto found = tabs[i]->extra_data.find(kPersistentSplitKey);
    if (found == tabs[i]->extra_data.end() || (found->second != "1" && found->second != "2")) return std::nullopt;
    if (found->second == "2") { if (focused >= 0) return std::nullopt; focused = i; }
  }
  return focused < 0 ? std::nullopt : std::make_optional(focused);
}

std::string ClosedTabTitle(const sessions::tab_restore::Tab& tab) {
  if (auto saved = tab.extra_data.find(kTabNameKey); saved != tab.extra_data.end()) {
    if (auto name = tab_names::Normalize(base::UTF8ToUTF16(saved->second)))
      return base::UTF16ToUTF8(*name);
  }
  if (tab.navigations.empty()) return "";
  const auto& nav = tab.navigations[tab.normalized_navigation_index()];
  return nav.title().empty() ? nav.virtual_url().spec() : base::UTF16ToUTF8(nav.title());
}

// A closed window is called by the name the person gave it, or by the page it
// showed. An unused Start Page says nothing about a window, so another tab's
// page is used where there is one. Private tabs are never recorded (D1).
std::string ClosedWindowTitle(const sessions::tab_restore::Window& window) {
  if (!window.user_title.empty()) return window.user_title;
  const auto start_page = [](const sessions::tab_restore::Tab& tab) {
    if (tab.navigations.empty()) return true;
    const auto& url = tab.navigations[tab.normalized_navigation_index()].virtual_url();
    return url == GURL("chrome://newtab/") || IsBandStartPage(url);
  };
  if (window.tabs.empty()) return "";
  const int selected = std::clamp(window.selected_tab_index, 0, static_cast<int>(window.tabs.size()) - 1);
  const auto* named = window.tabs[selected].get();
  if (start_page(*named))
    for (const auto& tab : window.tabs) if (!start_page(*tab)) { named = tab.get(); break; }
  return ClosedTabTitle(*named);
}

std::vector<const sessions::tab_restore::Tab*> ClosedEntryTabs(const sessions::tab_restore::Entry& entry) {
  using namespace sessions::tab_restore;
  if (entry.type == TAB) return {static_cast<const sessions::tab_restore::Tab*>(&entry)};
  std::vector<const sessions::tab_restore::Tab*> tabs;
  if (entry.type == SPLIT) for (const auto& tab : static_cast<const Split&>(entry).tabs) tabs.push_back(tab.get());
  if (entry.type == GROUP) for (const auto& tab : static_cast<const Group&>(entry).tabs) tabs.push_back(tab.get());
  return tabs;
}
std::string ClosedBatchId(const sessions::tab_restore::Entry& entry) {
  const auto tabs = ClosedEntryTabs(entry);
  std::string result;
  for (const auto* tab : tabs) {
    const auto found = tab->extra_data.find(kClosedBatchKey);
    if (found == tab->extra_data.end() || !base::Uuid::ParseLowercase(found->second).is_valid()) return "";
    if (!result.empty() && result != found->second) return "";
    result = found->second;
  }
  return result;
}
std::vector<SessionID> ClosedBatchEntries(sessions::TabRestoreService* service, const std::string& batch) {
  std::vector<std::pair<int, SessionID>> ordered;
  if (batch.empty()) return {};
  for (const auto& entry : service->entries()) {
    if (ClosedBatchId(*entry) != batch) continue;
    int first = 1000000;
    for (const auto* tab : ClosedEntryTabs(*entry)) {
      const auto found = tab->extra_data.find(kClosedBatchOrderKey); int order = 0;
      if (found == tab->extra_data.end() || !base::StringToInt(found->second, &order) || order < 0) return {};
      first = std::min(first, order);
    }
    ordered.emplace_back(first, entry->id);
  }
  std::ranges::sort(ordered, {}, &std::pair<int, SessionID>::first);
  std::vector<SessionID> result;
  for (const auto& [order, id] : ordered) result.push_back(id);
  return result;
}

base::ListValue ClosedEntries(Profile* profile) {
  base::ListValue result;
  auto* service = ClosedService(profile);
  if (!service) return result;
  std::map<std::string, size_t> batches;
  // The renderer expects oldest first; Chromium stores newest first.
  for (auto it = service->entries().rbegin(); it != service->entries().rend(); ++it) {
    const auto& entry = **it;
    std::string title;
    std::string url;
    std::string shared_tab_id;
    int count = 1;
    using namespace sessions::tab_restore;
    if (entry.type == TAB) {
      const auto& tab = static_cast<const sessions::tab_restore::Tab&>(entry);
      if (tab.navigations.empty()) continue;
      const auto& nav = tab.navigations[tab.normalized_navigation_index()];
      title = ClosedTabTitle(tab);
      if (auto saved = tab.extra_data.find(kSharedTabIdKey); saved != tab.extra_data.end())
        shared_tab_id = saved->second;
      url = nav.virtual_url().spec();
      if (title.empty()) title = url;
    } else if (entry.type == GROUP) {
      const auto& group = static_cast<const Group&>(entry);
      title = base::UTF16ToUTF8(group.visual_data.title());
      count = group.tabs.size();
      if (title.empty()) title = "Tab group";
    } else if (entry.type == WINDOW) {
      const auto& window = static_cast<const Window&>(entry);
      count = window.tabs.size();
      title = ClosedWindowTitle(window);
      if (title.empty()) title = "Window";
    } else {
      const auto& split = static_cast<const Split&>(entry);
      count = split.tabs.size();
      for (size_t i = 0; i < split.tabs.size(); ++i) {
        if (i) title += " + ";
        title += ClosedTabTitle(*split.tabs[i]);
      }
    }
    const auto batch = ClosedBatchId(entry);
    if (!batch.empty()) {
      const auto found = batches.find(batch);
      if (found != batches.end()) {
        auto& row = result[found->second].GetDict();
        row.Set("tabCount", row.FindInt("tabCount").value_or(0) + count);
        row.Set("held", false);
        continue;
      }
      batches.emplace(batch, result.size());
    }
    result.Append(base::DictValue().Set("id", base::NumberToString(entry.id.id()))
        .Set("title", title).Set("url", url).Set("tabCount", count).Set("sharedTabId", shared_tab_id)
        .Set("window", entry.type == sessions::tab_restore::WINDOW)
        .Set("closedAt", entry.timestamp.InMillisecondsFSinceUnixEpoch())
        .Set("held", SpaceHold::Get(profile) && SpaceHold::Get(profile)->HasClosed(entry.id.id())));
  }
  return result;
}

// A small internal Spaces store. Disk work is serialized across all windows;
// corruption and unsupported snapshots refuse rather than overwrite or drop tabs.
scoped_refptr<base::SequencedTaskRunner> SpaceRunner() {
  static base::NoDestructor<scoped_refptr<base::SequencedTaskRunner>> runner(
      base::ThreadPool::CreateSequencedTaskRunner({base::MayBlock(), base::TaskShutdownBehavior::BLOCK_SHUTDOWN}));
  return *runner;
}
class PersistentSplitData : public base::SupportsUserData::Data {
 public:
  explicit PersistentSplitData(bool focused = false) : focused(focused) {}
  bool focused;
};
void MarkPersistentSplit(BrowserWindowInterface* browser, content::WebContents* tab, bool enabled, bool focused = false) {
  if (enabled) tab->SetUserData(kPersistentSplitKey, std::make_unique<PersistentSplitData>(focused));
  else tab->RemoveUserData(kPersistentSplitKey);
  if (!browser->GetProfile()->IsOffTheRecord() && !blanc::private_tabs::IsPrivateTab(tab))
    if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
      service->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(tab), kPersistentSplitKey, enabled ? (focused ? "2" : "1") : "0");
}
// Ratio intents contain only durable UUIDs and a scalar, never browsing data.
std::string RatioIdentity(BrowserWindowInterface* browser, int first, int second) {
  if (IsMiniWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return "";
  const auto window = WindowIdentity(browser);
  const auto left = TabIdentity(browser->GetTabStripModel()->GetWebContentsAt(first));
  const auto right = TabIdentity(browser->GetTabStripModel()->GetWebContentsAt(second));
  if (!base::Uuid::ParseLowercase(window).is_valid() ||
      !base::Uuid::ParseLowercase(left).is_valid() ||
      !base::Uuid::ParseLowercase(right).is_valid()) return "";
  return window + "_" + left + "_" + right;
}
base::FilePath RatioPath(Profile* profile, const std::string& key) {
  return profile->GetPath().AppendASCII("BlancSplitRatios").AppendASCII(key);
}
bool WriteRatio(base::FilePath path, std::string value) {
  return base::DirectoryExists(path.DirName().DirName()) &&
      base::CreateDirectory(path.DirName()) &&
      base::ImportantFileWriter::WriteFileAtomically(path, value);
}
std::string ReadRatio(base::FilePath path) {
  std::string value;
  if (!base::ReadFileToStringWithMaxSize(path, &value, 64)) return "";
  return value;
}
void RetireRatio(base::FilePath path, std::string value, bool saved) {
  if (!saved) return;
  SpaceRunner()->PostTask(FROM_HERE, base::BindOnce([](base::FilePath path, std::string value) {
    if (ReadRatio(path) == value) base::DeleteFile(path);
  }, path, value));
}
// Keep failed flush work independent of the UI owner. Never recreate a service
// during profile shutdown, and stop when a newer intent replaces this record.
void FlushRatioIntent(base::WeakPtr<Profile> profile, base::FilePath path,
                      std::string value, int attempt = 0) {
  if (!profile) return;
  SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
      base::BindOnce(&ReadRatio, path),
      base::BindOnce([](base::WeakPtr<Profile> profile, base::FilePath path,
                        std::string value, int attempt, std::string current) {
        if (!profile || current != value) return;
        auto* session = SessionServiceFactory::GetForProfile(profile.get());
        if (!session) return;
        session->SaveAndFlushSession(base::BindOnce(
            [](base::WeakPtr<Profile> profile, base::FilePath path,
               std::string value, int attempt, bool saved) {
              if (saved) { RetireRatio(path, value, true); return; }
              if (!profile) return;
              base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
                  FROM_HERE, base::BindOnce(&FlushRatioIntent, profile, path,
                                           value, std::min(attempt + 1, 4)),
                  base::Milliseconds(std::min(500 * (1 << attempt), 5000)));
            }, profile, path, value, attempt));
      }, profile, path, value, attempt));
}
void RestoreClosedSplitMetadata(BrowserWindowInterface* browser,
    std::optional<int> focus, const std::vector<sessions::LiveTab*>& restored) {
  if (!focus || restored.size() != 2) return;
  auto* model = browser->GetTabStripModel();
  std::vector<int> indices;
  for (auto* live : restored) {
    if (!live) return;
    int index = -1;
    for (int i = 0; i < model->count(); ++i)
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)) == live->GetSessionID()) index = i;
    if (index < 0) return;
    indices.push_back(index);
  }
  const auto split = model->GetSplitForTab(indices[0]);
  if (!split || split != model->GetSplitForTab(indices[1])) return;
  for (int i = 0; i < 2; ++i)
    MarkPersistentSplit(browser, model->GetWebContentsAt(indices[i]), true, i == *focus);
  model->ActivateTabAt(indices[*focus]);
}

// A cancelled batch close can leave a live pane represented in Split history.
// Reuse only its exact durable identity, never a URL/title match.
std::optional<bool> RestorePartialSplit(BrowserWindowInterface* browser,
    sessions::TabRestoreService* service, const sessions::tab_restore::Entry& entry) {
  const auto focus = ClosedSplitFocus(entry);
  if (!focus) return std::nullopt;
  const auto& saved = static_cast<const sessions::tab_restore::Split&>(entry);
  std::vector<content::WebContents*> survivors(2, nullptr);
  bool ambiguous = false;
  for (int pane = 0; pane < 2; ++pane) {
    const auto identity = saved.tabs[pane]->extra_data.find(kTabIdentityKey);
    if (identity == saved.tabs[pane]->extra_data.end() || identity->second.empty())
      return std::nullopt;
    GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* other) {
      if (other->GetProfile() != browser->GetProfile() || IsHoldWindow(other)) return true;
      auto* tabs = other->GetTabStripModel();
      for (int i = 0; i < tabs->count(); ++i) {
        auto* tab = tabs->GetWebContentsAt(i);
        if (TabIdentity(tab) != identity->second) continue;
        if (other != browser || survivors[pane]) ambiguous = true;
        survivors[pane] = tab;
      }
      return true;
    });
  }
  if (ambiguous) return false;
  if (!survivors[0] && !survivors[1]) return std::nullopt;
  if (survivors[0] && survivors[1]) return false;
  const int retained = survivors[0] ? 0 : 1;
  const int missing = 1 - retained;
  auto* model = browser->GetTabStripModel();
  auto* survivor = survivors[retained];
  int index = model->GetIndexOfWebContents(survivor);
  if (index < 0 || TabPinned(model, index) || model->GetSplitForTab(index)) return false;
  const auto survivor_history_id = saved.tabs[retained]->id;
  const auto missing_history_id = saved.tabs[missing]->id;
  const auto visual = saved.visual_data;
  const auto restored = RestoreEntry(service, BrowserLiveTabContext::From(browser),
      missing_history_id);
  if (!restored || restored->size() != 1 || !(*restored)[0]) return false;
  content::WebContents* recovered = nullptr;
  for (int i = 0; i < model->count(); ++i)
    if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)) ==
        (*restored)[0]->GetSessionID()) recovered = model->GetWebContentsAt(i);
  if (!recovered) return false;
  survivors[missing] = recovered;
  index = model->GetIndexOfWebContents(survivor);
  int recovered_index = model->GetIndexOfWebContents(recovered);
  const auto group = model->GetTabGroupForTab(index);
  if (model->GetTabGroupForTab(recovered_index) != group) {
    if (group) AddToPinnedGroup(model, {recovered_index}, *group);
    else RemovePinnedGroup(model, {recovered_index});
  }
  const int left = model->GetIndexOfWebContents(survivors[0]);
  const int right = model->GetIndexOfWebContents(survivors[1]);
  const auto split = model->AddToNewSplit({left, right}, visual,
      split_tabs::SplitTabCreatedSource::kToolbarButton);
  if (left > right) model->ReverseTabsInSplit(split);
  for (int i = 0; i < 2; ++i) MarkPersistentSplit(browser, survivors[i], true, i == *focus);
  model->ActivateTabAt(model->GetIndexOfWebContents(survivors[*focus]));
  service->RemoveEntryById(survivor_history_id);
  return true;
}

void UpdatePersistentSplitFocus(BrowserWindowInterface* browser) {
  if (SessionRestore::IsRestoring(browser->GetProfile())) return;
  auto* model = browser->GetTabStripModel();
  const int active = model->active_index();
  if (active < 0) return;
  const auto split = model->GetSplitForTab(active);
  if (!split) return;
  for (int i = 0; i < model->count(); ++i) {
    if (model->GetSplitForTab(i) != split) continue;
    auto* tab = model->GetWebContentsAt(i);
    auto* data = static_cast<PersistentSplitData*>(tab->GetUserData(kPersistentSplitKey));
    if (data && data->focused != (i == active)) MarkPersistentSplit(browser, tab, true, i == active);
  }
}
std::optional<bool> RestoreClosedBatch(BrowserWindowInterface* browser,
    sessions::TabRestoreService* service, const sessions::tab_restore::Entry& selected) {
  const auto batch = ClosedBatchId(selected);
  if (batch.empty()) return std::nullopt;
  const auto ids = ClosedBatchEntries(service, batch);
  auto* context = BrowserLiveTabContext::From(browser);
  if (ids.empty() || !context) return false;
  bool success = true;
  std::string active_identity;
  for (const auto id : ids) {
    const sessions::tab_restore::Entry* entry = nullptr;
    for (const auto& candidate : service->entries()) if (candidate->id == id) entry = candidate.get();
    if (!entry) {success = false; continue;}
    for (const auto* tab : ClosedEntryTabs(*entry)) {
      const auto active = tab->extra_data.find(kClosedBatchActiveKey), identity = tab->extra_data.find(kTabIdentityKey);
      if (active != tab->extra_data.end() && active->second == "1" && identity != tab->extra_data.end()) active_identity = identity->second;
    }
    if (RestoreHeldClosed(browser, service, id)) continue;
    if (auto partial = RestorePartialSplit(browser, service, *entry)) {success &= *partial; continue;}
    const auto focus = ClosedSplitFocus(*entry);
    const auto collapsed = ClosedGroupCollapsed(*entry);
    const auto group = ClosedSavedGroup(*entry);
    const auto restored = RestoreEntry(service, context, id);
    if (!restored) {success = false; continue;}
    RestoreClosedSplitMetadata(browser, focus, *restored);
    RestoreClosedGroupCollapsed(browser, collapsed, group, *restored);
  }
  auto* model = browser->GetTabStripModel();
  for (int i = 0; i < model->count(); ++i)
    if (!active_identity.empty() && TabIdentity(model->GetWebContentsAt(i)) == active_identity) {model->ActivateTabAt(i); break;}
  return success;
}

bool ValidSpace(const base::DictValue& record) {
  const auto* tabs = record.FindList("tabs");
  const auto* groups = record.FindList("groups");
  auto active = record.FindInt("active");
  if (!tabs || tabs->empty() || tabs->size() > 500 || !groups ||
      groups->size() > tabs->size() || !active || *active < 0 ||
      *active >= static_cast<int>(tabs->size())) return false;
  std::set<int> ended;
  int prior = -1;
  for (const auto& value : *tabs) {
    if (!value.is_dict()) return false;
    const auto& tab = value.GetDict();
    if (const auto* shared = tab.Find("sharedId"); shared &&
        (!shared->is_string() || shared->GetString().size() != 32 ||
         !std::ranges::all_of(shared->GetString(), [](char c) {return base::IsHexDigit(c);}))) return false;
    if (const auto* home = tab.Find("pinnedHomeUrl"); home &&
        (!home->is_string() || !ValidPinnedHome(GURL(home->GetString())))) return false;
    const auto* url = tab.FindString("url");
    const auto pin = tab.FindBool("pinned");
    const auto group = tab.FindInt("group");
    if (!url || url->size() > 8192 || !pin || !group || *group < -1 ||
        *group >= static_cast<int>(groups->size())) return false;
    const GURL parsed(*url);
    if (!parsed.is_valid() || parsed.has_username() || parsed.has_password() ||
        (!parsed.SchemeIsHTTPOrHTTPS() && parsed != GURL("chrome://newtab/"))) return false;
    // Blanc pins may belong to a named group; native pinned-prefix order is
    // not a persistence invariant. Group contiguity is still required below.
    if (*group != prior) { if (prior >= 0) ended.insert(prior); if (ended.contains(*group)) return false; }
    prior = *group;
  }
  for (const auto& value : *groups) {
    if (!value.is_dict()) return false;
    const auto& group = value.GetDict();
    if (const auto* shared = group.Find("sharedId"); shared &&
        (!shared->is_string() || shared->GetString().size() != 32 ||
         !std::ranges::all_of(shared->GetString(), [](char c) {return base::IsHexDigit(c);}))) return false;
    const auto* name = group.FindString("name");
    const auto color = group.FindInt("color");
    if (!name || name->size() > 512 || !color || *color < 0 || *color > 8 ||
        !group.FindBool("collapsed")) return false;
  }
  // PR993 columns: optional for legacy records, both required when present.
  const auto* splits = record.FindList("splits");
  const auto* ids = record.FindList("splitIds");
  if (record.contains("splits") || record.contains("splitIds")) {
    if (!splits || !ids || ids->size() != tabs->size() || splits->size() > tabs->size() / 2) return false;
    std::map<std::string, std::vector<int>> membership;
    for (size_t i = 0; i < ids->size(); ++i) {
      if ((*ids)[i].is_none()) continue;
      if (!(*ids)[i].is_string()) return false;
      membership[(*ids)[i].GetString()].push_back(i);
    }
    if (membership.size() != splits->size()) return false;
    std::set<std::string> seen;
    for (const auto& value : *splits) {
      if (!value.is_dict()) return false;
      const auto& split = value.GetDict();
      const auto* id = split.FindString("id");
      const auto* layout = split.FindDict("layout");
      const auto focus = split.FindInt("focusedIndex");
      if (!id || *id != "split-" + base::NumberToString(seen.size()) || !seen.insert(*id).second || !membership.contains(*id) || !layout || !focus || *focus < 0 || *focus > 1) return false;
      const auto& members = membership.at(*id);
      if (members.size() != 2 || members[1] != members[0] + 1 ||
          (std::ranges::contains(members, *active) && *active != members[*focus])) return false;
      const auto* kind = layout->FindString("kind");
      const auto* widths = layout->FindList("widths");
      if (!kind || *kind != "columns" || !widths || widths->size() != 2) return false;
      auto a = (*widths)[0].GetIfDouble(), b = (*widths)[1].GetIfDouble();
      if (!a || !b || !std::isfinite(*a) || !std::isfinite(*b) || *a < .2 || *b < .2 || std::abs(*a + *b - 1) > 1e-6) return false;
      const auto& first = (*tabs)[members[0]].GetDict();
      const auto& second = (*tabs)[members[1]].GetDict();
      if (*first.FindBool("pinned") || *second.FindBool("pinned") || first.FindInt("group") != second.FindInt("group")) return false;
    }
  }
  return true;
}
// The Spaces menu's count, kept with the Space's name as saves happen.
void NoteSpaceTabCount(Profile* profile, const std::string& name, size_t tabs) {
  auto* prefs = profile->GetOriginalProfile()->GetPrefs();
  auto meta = prefs->GetDict(kSpacesMetaPref).Clone();
  auto* items = meta.FindDict("items");
  auto* item = items ? items->FindDict(name) : nullptr;
  if (!item || item->FindInt("tabCount") == static_cast<int>(tabs)) return;
  item->Set("tabCount", static_cast<int>(tabs));
  prefs->SetDict(kSpacesMetaPref, std::move(meta));
}

// A page still arriving. A frame that keeps reloading leaves IsLoading() true
// for good once the document itself has loaded, and that page can be set aside.
bool MainDocumentLoading(content::WebContents* tab) {
  return tab->IsLoading() && (!tab->IsDocumentOnLoadCompletedInPrimaryMainFrame() ||
      tab->GetController().GetPendingEntry());
}

std::optional<base::DictValue> CaptureNativeSpace(BrowserWindowInterface* browser,
                                                   bool before_close_all) {
  if (IsMiniWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return std::nullopt;
  auto* model = browser->GetTabStripModel();
  // Window teardown is not a set of user tab removals. Keep the last complete
  // Space/Sync capture while close-all drains the model, or its last tab exits.
  // WillCloseAllTabs observes the intact model before teardown and must
  // flush recent user removals, including a now private-only Space. Only
  // that callback opts in; periodic captures still refuse a draining model.
  if ((model->closing_all() && !before_close_all) || model->empty()) return std::nullopt;
  // Temporary Glance is never serialized as persistent Split View.
  for (auto* owner : Owner::Live()) if (owner->browser == browser && owner->glance_main >= 0) return std::nullopt;
  base::ListValue tabs, groups, splits, split_ids;
  std::map<split_tabs::SplitTabId, std::string> captured_splits;
  UpdatePersistentSplitFocus(browser);
  const auto order = GroupsInOrder(model);
  for (const auto& id : order) {
    const auto* v = GroupVisuals(model, id);
    if (!v) return std::nullopt;
    auto group = base::DictValue().Set("name", base::UTF16ToUTF8(v->title()))
        .Set("color", static_cast<int>(v->color())).Set("collapsed", v->is_collapsed());
    const auto shared = WindowSharedGroup(browser, id.ToString());
    if (!shared.empty()) group.Set("sharedId", shared);
    groups.Append(std::move(group));
  }
  // A Space never holds a private tab (shipping), so private tabs are left
  // out and the active index counts only the tabs the Space keeps.
  int active = 0;
  bool active_private = false;
  for (int i = 0; i < model->count(); ++i) {
    auto* tab = model->GetWebContentsAt(i);
    if (blanc::private_tabs::IsPrivateTab(tab)) {
      // A split is saved whole or not at all.
      if (model->GetSplitForTab(i)) return std::nullopt;
      active_private |= i == model->active_index();
      continue;
    }
    if (i == model->active_index()) active = static_cast<int>(tabs.size());
    // A page in flight can't be saved. Unsaved work can: a set-aside page stays
    // live, and neither the room budget nor quieting lets one with a beforeunload
    // handler go.
    if (MainDocumentLoading(tab)) return std::nullopt;
    if (auto id = model->GetSplitForTab(i)) {
      if (!tab->GetUserData(kPersistentSplitKey)) return std::nullopt;
      if (!captured_splits.contains(*id)) {
        auto* data = model->GetSplitData(*id);
        const auto range = data->GetIndexRange();
        const auto* visual = data->visual_data();
        if (range.length() != 2 ||
            visual->split_layout() != split_tabs::SplitTabLayout::kSideBySide) return std::nullopt;
        const double ratio = visual->split_ratio();
        int focus = -1;
        for (int j = range.start(); j < static_cast<int>(range.end()); ++j) {
          auto* member = static_cast<PersistentSplitData*>(model->GetWebContentsAt(j)->GetUserData(kPersistentSplitKey));
          if (!member) return std::nullopt;
          if (member->focused) { if (focus >= 0) return std::nullopt; focus = j - range.start(); }
        }
        if (focus < 0) return std::nullopt;
        const std::string key = "split-" + base::NumberToString(captured_splits.size());
        splits.Append(base::DictValue().Set("id", key)
            .Set("layout", base::DictValue().Set("kind", "columns").Set("widths", base::ListValue().Append(ratio).Append(1 - ratio)))
            .Set("focusedIndex", focus));
        captured_splits.emplace(*id, key);
      }
      split_ids.Append(captured_splits.at(*id));
    } else split_ids.Append(base::Value());
    GURL url = tab->GetLastCommittedURL();
    if (!tab->GetPrimaryMainFrame()->IsRenderFrameLive() && tab->GetController().NeedsReload())
      url = tab->GetVisibleURL();
    if (tab->GetVisibleURL() == GURL("chrome://newtab/") || IsRegularStartPage(url)) url = GURL("chrome://newtab/");
    int group_index = -1;
    if (const auto group = model->GetTabGroupForTab(i)) {
      const auto it = std::ranges::find(order, *group);
      if (it == order.end()) return std::nullopt;
      group_index = it - order.begin();
    }
    auto saved_tab = base::DictValue().Set("url", url.spec()).Set("pinned", TabPinned(model, i)).Set("group", group_index);
    const auto home = PinnedHome(tab);
    if (TabPinned(model, i) && !home.empty()) saved_tab.Set("pinnedHomeUrl", home);
    const auto shared_id = SharedTabId(tab);
    if (!shared_id.empty()) saved_tab.Set("sharedId", shared_id);
    const auto replay = SharedColdNavigationToken(tab);
    if (!replay.empty()) saved_tab.Set("sharedColdNavigation", replay);
    if (!tab->GetPrimaryMainFrame()->IsRenderFrameLive() && tab->GetController().NeedsReload())
      saved_tab.Set("deferredLink", true);
    tabs.Append(std::move(saved_tab));
    if (HasInheritedDocumentPolicy(tab)) tabs.back().GetDict().Set("inheritsDocumentPolicy", true);
  }
  // With only private tabs left the Space holds a Start Page, as shipping's
  // does: the pages closed from it must not come back from an older record.
  if (tabs.empty()) {
    tabs.Append(base::DictValue().Set("url", "chrome://newtab/").Set("pinned", false).Set("group", -1));
    active = 0;
  }
  // A private tab isn't saved, so the saved active tab stays as it was.
  if (active_private) {
    for (auto* owner : Owner::Live()) {
      if (owner->browser != browser || !owner->space_saved) continue;
      active = std::clamp(owner->space_saved->FindInt("active").value_or(0), 0, static_cast<int>(tabs.size()) - 1);
    }
  }
  // Groups only private tabs referenced stay out, as in shipping's session
  // file, and the kept tabs' group indexes follow.
  std::vector<int> remap(groups.size(), -1);
  base::ListValue kept_groups;
  for (auto& entry : tabs) {
    const int group = entry.GetDict().FindInt("group").value_or(-1);
    if (group < 0) continue;
    if (remap[group] < 0) { remap[group] = static_cast<int>(kept_groups.size()); kept_groups.Append(groups[group].Clone()); }
    entry.GetDict().Set("group", remap[group]);
  }
  auto record = base::DictValue().Set("tabs", std::move(tabs)).Set("groups", std::move(kept_groups)).Set("active", active);
  // Keep unsplit legacy records byte-shape compatible with existing journals.
  if (!splits.empty()) { record.Set("splits", std::move(splits)); record.Set("splitIds", std::move(split_ids)); }
  // A kept index can land on an unfocused split pane, which isn't a saved state.
  if (active_private) {
    const int count = static_cast<int>(record.FindList("tabs")->size());
    for (int i = 0; i < count && !ValidSpace(record); ++i) record.Set("active", i);
  }
  if (!ValidSpace(record)) return std::nullopt;
  return record;
}
// A batch plan is grouped into drawn rows so a split can roll back whole.
content::WebContents* AddDeferredSpaceLink(BrowserWindowInterface* browser, const GURL& url, const std::string& title) {
  sessions::tab_restore::Tab saved;
  sessions::SerializedNavigationEntry navigation;
  navigation.set_index(0); navigation.set_virtual_url(url); navigation.set_title(base::UTF8ToUTF16(title));
  saved.navigations.push_back(std::move(navigation)); saved.current_navigation_index = 0;
  // The lower-level native restore creates an inactive controller without
  // enrolling a hidden hold-window tab in Chromium's background load queue.
  return chrome::AddRestoredTab(browser, saved.navigations,
      browser->GetTabStripModel()->count(), 0, "", std::nullopt, false, false,
      base::TimeTicks(), base::Time(), nullptr, saved.user_agent_override,
      saved.extra_data, false, false);
}

std::optional<base::ListValue> SpaceBatchRows(TabStripModel* model, const base::ListValue& ids, bool memory_only = false) {
  const auto eligible = [&](int at) { return memory_only ? CanPlaceBatchTab(model, at) : CanMoveTabToSpace(model, at, true); };
  const auto pages = BatchPages(model, ids);
  if (pages.empty()) return std::nullopt;
  base::ListValue rows;
  std::set<split_tabs::SplitTabId> seen;
  for (auto* page : pages) {
    const int at = model->GetIndexOfWebContents(page);
    if (!eligible(at)) return std::nullopt;
    const auto split = model->GetSplitForTab(at);
    if (split && seen.contains(*split)) continue;
    base::DictValue row;
    base::ListValue members;
    if (split) {
      seen.insert(*split);
      const auto* data = model->GetSplitData(*split);
      const auto range = data->GetIndexRange();
      if (range.length() != 2 || data->visual_data()->split_layout() != split_tabs::SplitTabLayout::kSideBySide)
        return std::nullopt;
      int focused = -1;
      for (int i = range.start(); i < static_cast<int>(range.end()); ++i) {
        auto* member = model->GetWebContentsAt(i);
        const auto* state = static_cast<PersistentSplitData*>(member->GetUserData(kPersistentSplitKey));
        if (!state || !eligible(i)) return std::nullopt;
        if (state->focused) { if (focused >= 0) return std::nullopt; focused = i - range.start(); }
        members.Append(base::DictValue().Set("id", sessions::SessionTabHelper::IdForTab(member).id())
            .Set("url", member->GetLastCommittedURL().spec()));
      }
      if (focused < 0) return std::nullopt;
      row.Set("ratio", data->visual_data()->split_ratio()); row.Set("focused", focused);
    } else {
      members.Append(base::DictValue().Set("id", sessions::SessionTabHelper::IdForTab(page).id())
          .Set("url", page->GetLastCommittedURL().spec()));
    }
    row.Set("members", std::move(members)); rows.Append(std::move(row));
  }
  return rows;
}
// Bind a group move to its exact membership and visuals across the disk write.
// BatchPages can expand splits; refuse if that would take a nonmember along.
std::optional<base::ListValue> SpaceGroupRows(TabStripModel* model, const base::ListValue& ids,
                                            const std::string& group_id) {
  auto rows = SpaceBatchRows(model, ids);
  if (!rows || group_id.empty()) return rows;
  const auto group = FindGroup(model, group_id);
  if (!group) return std::nullopt;
  const auto* visual = GroupVisuals(model, *group);
  base::ListValue actual;
  for (int i = 0; i < model->count(); ++i)
    if (model->GetTabGroupForTab(i) == group)
      actual.Append(sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id());
  if (actual != ids || !visual) return std::nullopt;
  for (auto& value : *rows) {
    for (const auto& member : *value.GetDict().FindList("members"))
      if (!std::ranges::any_of(actual, [&](const auto& id) { return id.GetInt() == *member.GetDict().FindInt("id"); }))
        return std::nullopt;
    value.GetDict().Set("landingGroup", base::DictValue().Set("name", base::UTF16ToUTF8(visual->title()))
        .Set("color", static_cast<int>(visual->color())).Set("collapsed", visual->is_collapsed()));
  }
  return rows;
}
std::optional<base::DictValue> SpaceRecordWithRows(const base::DictValue* prior, const base::ListValue& rows) {
  std::optional<base::DictValue> next;
  if (prior) next = prior->Clone();
  for (const auto& value : rows) {
    const auto& row = value.GetDict();
    const auto& members = *row.FindList("members");
    for (const auto& member : members) {
      bool replaced = false;
      next = SpaceRecordWithTab(next ? &*next : nullptr, GURL(*member.GetDict().FindString("url")), &replaced);
      if (!next) return std::nullopt;
    }
    if (auto ratio = row.FindDouble("ratio")) {
      const size_t count = next->FindList("tabs")->size();
      if (!next->FindList("splitIds")) {
        base::ListValue ids;
        for (size_t i = 0; i < count; ++i) ids.Append(base::Value());
        next->Set("splitIds", std::move(ids));
      }
      if (!next->FindList("splits")) next->Set("splits", base::ListValue());
      const std::string key = "split-" + base::NumberToString(next->FindList("splits")->size());
      next->FindList("splits")->Append(base::DictValue().Set("id", key)
          .Set("layout", base::DictValue().Set("kind", "columns").Set("widths", base::ListValue().Append(*ratio).Append(1 - *ratio)))
          .Set("focusedIndex", *row.FindInt("focused")));
      auto* ids = next->FindList("splitIds");
      const int start = static_cast<int>(count - members.size());
      for (size_t i = count - members.size(); i < count; ++i) (*ids)[i] = base::Value(key);
      if (*next->FindInt("active") >= start) next->Set("active", start + *row.FindInt("focused"));
    }
  }
  if (next && !rows.empty()) {
    if (const auto* landing = rows.front().GetDict().FindDict("landingGroup")) {
      auto* groups = next->FindList("groups");
      int group = -1;
      for (size_t i = 0; i < groups->size(); ++i)
        if (base::i18n::ToLower(base::UTF8ToUTF16(*(*groups)[i].GetDict().FindString("name"))) ==
            base::i18n::ToLower(base::UTF8ToUTF16(*landing->FindString("name")))) { group = static_cast<int>(i); break; }
      if (group < 0) { group = static_cast<int>(groups->size()); groups->Append(landing->Clone()); }
      auto* tabs = next->FindList("tabs");
      size_t count = 0;
      for (const auto& row : rows) count += row.GetDict().FindList("members")->size();
      const size_t start = tabs->size() - count;
      // Chromium groups are contiguous. Keep existing members in order, move
      // that block last, then append arrivals. Reorder split columns together.
      std::vector<size_t> order;
      for (size_t i = 0; i < start; ++i) if (*(*tabs)[i].GetDict().FindInt("group") != group) order.push_back(i);
      for (size_t i = 0; i < start; ++i) if (*(*tabs)[i].GetDict().FindInt("group") == group) order.push_back(i);
      for (size_t i = start; i < tabs->size(); ++i) { (*tabs)[i].GetDict().Set("group", group); order.push_back(i); }
      base::ListValue ordered, split_ids;
      const auto* splits = next->FindList("splitIds");
      const int active = *next->FindInt("active");
      for (size_t i : order) {
        if (static_cast<int>(i) == active) next->Set("active", static_cast<int>(ordered.size()));
        ordered.Append((*tabs)[i].Clone());
        if (splits) split_ids.Append((*splits)[i].Clone());
      }
      next->Set("tabs", std::move(ordered));
      if (splits) next->Set("splitIds", std::move(split_ids));
    }
  }
  return next && ValidSpace(*next) ? std::move(next) : std::nullopt;
}
void RestoreBatchSplit(BrowserWindowInterface* browser, const base::DictValue& row) {
  const auto ratio = row.FindDouble("ratio");
  if (!ratio) return;
  auto* model = browser->GetTabStripModel();
  std::vector<int> indices;
  for (const auto& member : *row.FindList("members")) {
    const int id = *member.GetDict().FindInt("id");
    for (int i = 0; i < model->count(); ++i)
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == id) indices.push_back(i);
  }
  if (indices.size() != 2 || model->GetSplitForTab(indices[0]) || model->GetSplitForTab(indices[1])) return;
  auto* active = model->GetActiveWebContents();
  std::vector<content::WebContents*> pages;
  for (int index : indices) pages.push_back(model->GetWebContentsAt(index));
  model->AddToNewSplit(indices, split_tabs::SplitTabVisualData(split_tabs::SplitTabLayout::kSideBySide, *ratio),
      split_tabs::SplitTabCreatedSource::kToolbarButton);
  for (size_t i = 0; i < pages.size(); ++i)
    MarkPersistentSplit(browser, pages[i], true, static_cast<int>(i) == *row.FindInt("focused"));
  if (active) model->ActivateTabAt(model->GetIndexOfWebContents(active));
}
base::DictValue SpaceDisk(base::FilePath path, std::string method,
                          std::string name, base::DictValue capture) {
  const auto journal = path.AddExtensionASCII("switch");
  if (method == "spaceRollback" || method == "spaceCommit") {
    if (!base::PathExists(journal)) {
      if (method == "spaceRollback" && !name.empty())
        return SpaceDisk(path, "spaceResume", name, base::DictValue());
      return base::DictValue().Set("none", true);
    }
    std::string bytes;
    if (!base::ReadFileToStringWithMaxSize(journal, &bytes, 4 * 1024 * 1024)) return base::DictValue().Set("error", "Switch recovery record unreadable.");
    auto intent = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_RFC);
    if (!intent || (intent->FindInt("version") != 1 && intent->FindInt("version") != 2 && intent->FindInt("version") != 3 && intent->FindInt("version") != 4) || !intent->FindString("id") || !intent->FindString("source_name") || !intent->FindDict("source") || !ValidSpace(*intent->FindDict("source")) || !intent->FindDict("destination") || !ValidSpace(*intent->FindDict("destination"))) return base::DictValue().Set("error", "Switch recovery record invalid; retained.");
    if (intent->FindInt("version").value_or(0) >= 2 && (!intent->FindString("source_window") || !base::Uuid::ParseLowercase(*intent->FindString("source_window")).is_valid())) return base::DictValue().Set("error", "Switch window identity invalid; retained.");
    if (intent->FindInt("version").value_or(0) >= 3) {
      const auto* ids = intent->FindList("source_tabs");
      std::set<std::string> unique;
      if (!ids || ids->size() != intent->FindDict("source")->FindList("tabs")->size())
        return base::DictValue().Set("error", "Switch tab identities invalid; retained.");
      for (const auto& value : *ids)
        if (!value.is_string() || !base::Uuid::ParseLowercase(value.GetString()).is_valid() ||
            !unique.insert(value.GetString()).second)
          return base::DictValue().Set("error", "Switch tab identities invalid; retained.");
    }
    if (method == "spaceCommit") {
      if (*intent->FindString("id") != name || !base::DeleteFile(journal)) return base::DictValue().Set("error", "Switch completion could not be recorded.");
      return base::DictValue();
    }
    auto result = base::DictValue().Set("record", intent->FindDict("source")->Clone()).Set("transaction", *intent->FindString("id")).Set("source_name", *intent->FindString("source_name")).Set("source_window", intent->FindString("source_window") ? *intent->FindString("source_window") : "");
    if (intent->FindInt("version").value_or(0) >= 3)
      result.Set("source_tabs", intent->FindList("source_tabs")->Clone());
    return result;
  }
  if ((method == "previewSpaceSave" || method == "previewSpaceOpen" || method == "previewSpaceRecover") && base::PathExists(journal)) return base::DictValue().Set("error", "Interrupted switch pending; saved spaces unchanged.");
  base::DictValue store;
  const bool recover = method == "previewSpaceRecover";
  const auto load_path = recover ? path.AddExtensionASCII("backup") : path;
  if (!recover && !base::PathExists(path) && base::PathExists(path.AddExtensionASCII("backup")))
    return base::DictValue().Set("error", "Space store missing; recover the previous checkpoint explicitly.");
  if (recover && !base::PathExists(load_path))
    return base::DictValue().Set("error", "No previous space checkpoint exists.");
  if (base::PathExists(load_path)) {
    std::string bytes;
    if (!base::ReadFileToStringWithMaxSize(load_path, &bytes, 4 * 1024 * 1024))
      return base::DictValue().Set("error", "Space store unreadable; unchanged.");
    auto parsed = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_RFC);
    if (!parsed || (parsed->FindInt("version") != 1 && parsed->FindInt("version") != 2) || !parsed->FindDict("items"))
      return base::DictValue().Set("error", "Space store invalid; unchanged.");
    store = std::move(*parsed);
  } else { store.Set("version", 1); store.Set("items", base::DictValue()); }
  auto* items = store.FindDict("items");
  if (items->size() > 25) return base::DictValue().Set("error", "Space limit exceeded.");
  for (const auto [key, value] : *items) {
    if (key.empty() || key.size() > 120 || !value.is_dict() || !ValidSpace(value.GetDict()))
      return base::DictValue().Set("error", "Space record invalid; unchanged.");
  }
  if (method == "spaceResume") {
    const auto* item = items->FindDict(name);
    return item ? base::DictValue().Set("resume", name).Set("record", item->Clone())
                : base::DictValue().Set("none", true);
  }
  if (method == "sharedRecords") return base::DictValue().Set("records", items->Clone());
  if (method == "importSpaces") {
    if (base::PathExists(journal)) return base::DictValue().Set("error", "space-busy");
    if (items->size() + capture.size() > 25) return base::DictValue().Set("error", "no-room").Set("remainingSlots", std::max(0, 25 - static_cast<int>(items->size())));
    std::set<std::u16string> names;
    for (auto [id, value] : *items) if (const auto* imported_name = value.GetDict().FindString("importName")) names.insert(base::i18n::ToLower(base::UTF8ToUTF16(*imported_name)));
    for (auto [id, value] : capture) {
      if (!base::Uuid::ParseLowercase(id).is_valid() || items->contains(id) || !value.is_dict() || !ValidSpace(value.GetDict())) return base::DictValue().Set("error", "invalid-plan");
      const auto* imported_name = value.GetDict().FindString("importName");
      if (!imported_name || imported_name->empty() || imported_name->size() > 512 || !names.insert(base::i18n::ToLower(base::UTF8ToUTF16(*imported_name))).second) return base::DictValue().Set("error", "space-changed");
    }
    if (capture.empty()) return base::DictValue();
    for (auto [id, value] : capture) items->Set(id, value.Clone());
    auto bytes = base::WriteJson(store);
    if (!bytes || bytes->size() > 4 * 1024 * 1024 || !base::ImportantFileWriter::WriteFileAtomically(path, *bytes)) return base::DictValue().Set("error", "write-failed");
    return base::DictValue();
  }
  if (method == "sharedSave") {
    if (base::PathExists(journal)) return base::DictValue().Set("error", "Switch pending.");
    for (auto [id, change] : capture) {
      if (!change.is_dict()) return base::DictValue().Set("error", "Invalid shared write.");
      const auto* before = change.GetDict().Find("before");
      const auto* current = items->Find(id);
      const auto* after = change.GetDict().FindDict("after");
      if ((before && (!current || *current != *before)) || (!before && current) || !after || !ValidSpace(*after))
        return base::DictValue().Set("error", "Space changed; retry required.");
    }
    for (auto [id, change] : capture) items->Set(id, change.GetDict().FindDict("after")->Clone());
    auto bytes = base::WriteJson(store);
    if (!bytes || !base::ImportantFileWriter::WriteFileAtomically(path, *bytes)) return base::DictValue().Set("error", "Shared Space save failed.");
    return base::DictValue();
  }
  // Move to Space reads the record it will add a tab to.
  if (method == "spaceRecord") {
    const auto* item = items->FindDict(name);
    if (!item) return base::DictValue().Set("error", "Space does not exist.");
    return base::DictValue().Set("record", item->Clone());
  }
  if (method == "spaceForget") {
    items->Remove(name);
    auto json = base::WriteJson(store);
    if (!json || !base::ImportantFileWriter::WriteFileAtomically(path, *json))
      return base::DictValue().Set("error", "Space write failed.");
    return base::DictValue();
  }
  if (method == "previewSpaceSave") {
    if (!ValidSpace(capture) || (!items->contains(name) && items->size() >= 25))
      return base::DictValue().Set("error", "Cannot save this space.");
    // Preserve the validated previous generation before replacing the main
    // file. Recovery is explicit; corrupt data is never silently overwritten.
    auto previous = base::WriteJson(store);
    if (!previous || !base::ImportantFileWriter::WriteFileAtomically(path.AddExtensionASCII("backup"), *previous))
      return base::DictValue().Set("error", "Previous space checkpoint write failed.");
    if (!capture.contains("sharedCapture")) {
      if (const auto* prior = items->FindDict(name))
        if (const auto* shared = prior->FindDict("sharedCapture")) capture.Set("sharedCapture", shared->Clone());
    }
    if (capture.contains("splits")) store.Set("version", 2);
    items->Set(name, std::move(capture));
    auto json = base::WriteJson(store);
    if (!json || !base::ImportantFileWriter::WriteFileAtomically(path, *json))
      return base::DictValue().Set("error", "Space write failed.");
  }
  if (recover) {
    auto json = base::WriteJson(store);
    if (!json || !base::ImportantFileWriter::WriteFileAtomically(path, *json))
      return base::DictValue().Set("error", "Space recovery write failed.");
  }
  if (method == "previewSpaceOpen") {
    const auto* item = items->FindDict(name);
    if (!item) return base::DictValue().Set("error", "Space does not exist.");
    const auto* source_key = capture.FindString("_source_name");
    const std::string source_name = source_key ? *source_key : "";
    const auto* window_key = capture.FindString("_source_window");
    const std::string window_id = window_key ? *window_key : "";
    auto* source_ids = capture.FindList("_source_tabs");
    if (!source_ids || source_ids->size() != capture.FindList("tabs")->size())
      return base::DictValue().Set("error", "Source tab identities unavailable.");
    std::set<std::string> unique_ids;
    for (const auto& value : *source_ids)
      if (!value.is_string() || !base::Uuid::ParseLowercase(value.GetString()).is_valid() ||
          !unique_ids.insert(value.GetString()).second)
        return base::DictValue().Set("error", "Source tab identities ambiguous.");
    auto tab_ids = source_ids->Clone();
    capture.Remove("_source_tabs");
    capture.Remove("_source_name");
    capture.Remove("_source_window");
    if (!base::Uuid::ParseLowercase(window_id).is_valid()) return base::DictValue().Set("error", "Source window identity unavailable.");
    const auto* source = items->FindDict(source_name);
    // Shared Spaces adds its own durable metadata to even an unshared record.
    // Compare every field of the native capture, which does not contain that
    // metadata; keep the stored record and its shared bindings unchanged.
    auto native_source = source ? source->Clone() : base::DictValue();
    native_source.Remove("sharedCapture");
    if (!source || native_source != capture) return base::DictValue().Set("error", "Source space is not durably saved.");
    const std::string transaction = base::Uuid::GenerateRandomV4().AsLowercaseString();
    auto intent = base::WriteJson(base::DictValue().Set("version", capture.contains("splits") || item->contains("splits") ? 4 : 3).Set("source_tabs", std::move(tab_ids)).Set("source_window", window_id).Set("id", transaction).Set("source_name", source_name).Set("source", capture.Clone()).Set("destination", item->Clone()));
    if (!intent || !base::ImportantFileWriter::WriteFileAtomically(journal, *intent)) return base::DictValue().Set("error", "Switch intent write failed; tabs unchanged.");
    return base::DictValue().Set("record", item->Clone()).Set("transaction", transaction);
  }
  base::ListValue names;
  for (const auto [key, value] : *items) names.Append(key);
  return base::DictValue().Set("names", std::move(names));
}

#include "blanc/browser/ui/desktop_shared_spaces.inc"

// Read Chromium's installed theme; private windows retain their private appearance.
// Image bytes come from the validated native theme pack, never a renderer path.
base::DictValue InstalledTheme(Profile* profile, bool images = false) {
  base::DictValue result;
  if (profile->IsOffTheRecord()) return result;
  auto* service = ThemeServiceFactory::GetForProfile(profile);
  if (!service || !service->UsingExtensionTheme()) return result;
  auto* supplier = service->GetThemeSupplier();
  if (!supplier) return result;
  result.Set("id", service->GetThemeID());
  const auto color = [&](const char* name, int property) {
    SkColor value = ThemeProperties::GetDefaultColor(property, false);
    supplier->GetColor(property, &value);
    result.Set(name, base::StringPrintf("#%02x%02x%02x",
        SkColorGetR(value), SkColorGetG(value), SkColorGetB(value)));
  };
  color("frame", ThemeProperties::COLOR_FRAME_ACTIVE);
  color("surface", ThemeProperties::COLOR_TOOLBAR);
  color("text", ThemeProperties::COLOR_TOOLBAR_TEXT);
  color("background", ThemeProperties::COLOR_NTP_BACKGROUND);
  color("backgroundText", ThemeProperties::COLOR_NTP_TEXT);
  color("link", ThemeProperties::COLOR_NTP_LINK);
  const auto& toolbar_provider = ThemeService::GetThemeProviderForProfile(profile);
  if (toolbar_provider.HasCustomImage(IDR_THEME_TOOLBAR)) {
    result.Set("toolbarImage", "chrome://blanc-prototype/theme-toolbar.png?" + service->GetThemeID());
    SkColor foreground = ThemeProperties::GetDefaultColor(ThemeProperties::COLOR_TOOLBAR_TEXT, false);
    supplier->GetColor(ThemeProperties::COLOR_TAB_FOREGROUND_ACTIVE_FRAME_ACTIVE, &foreground);
    result.Set("toolbarImageText", base::StringPrintf("#%02x%02x%02x",
        SkColorGetR(foreground), SkColorGetG(foreground), SkColorGetB(foreground)));
  }
  if (images) {
    const auto& provider = ThemeService::GetThemeProviderForProfile(profile);
    const auto image = [&](const char* name, int resource) {
      if (!provider.HasCustomImage(resource)) return;
      auto bytes = provider.GetRawData(resource, ui::k100Percent);
      if (bytes && bytes->size() && bytes->size() <= 8 * 1024 * 1024)
        result.Set(name, std::string("chrome://blanc-prototype/") +
            (resource == IDR_THEME_NTP_BACKGROUND ? "theme-background.png?" : "theme-attribution.png?") + service->GetThemeID());
    };
    image("image", IDR_THEME_NTP_BACKGROUND);
    image("attribution", IDR_THEME_NTP_ATTRIBUTION);
    const int alignment = provider.GetDisplayProperty(ThemeProperties::NTP_BACKGROUND_ALIGNMENT);
    result.Set("position", std::string(alignment & ThemeProperties::ALIGN_LEFT ? "left" :
        alignment & ThemeProperties::ALIGN_RIGHT ? "right" : "center") + " " +
        (alignment & ThemeProperties::ALIGN_TOP ? "top" :
         alignment & ThemeProperties::ALIGN_BOTTOM ? "bottom" : "center"));
    const int tiling = provider.GetDisplayProperty(ThemeProperties::NTP_BACKGROUND_TILING);
    result.Set("repeat", tiling == ThemeProperties::REPEAT ? "repeat" :
        tiling == ThemeProperties::REPEAT_X ? "repeat-x" :
        tiling == ThemeProperties::REPEAT_Y ? "repeat-y" : "no-repeat");
  }
  return result;
}

// The committed page's certificate state, which the host turns into
// shipping's siteInfo (V8: Chromium's warning page and decisions stand in for
// blanc://error and shipping's continue): {state: "error", error} while
// Chromium's certificate warning shows, {state: "exception"} for a page
// loaded past one, null otherwise. Each navigation entry keeps its own.
base::Value CertificateState(content::WebContents* contents) {
  auto* entry = contents->GetController().GetLastCommittedEntry();
  if (!entry || !net::IsCertStatusError(entry->GetSSL().cert_status)) return base::Value();
  if (entry->GetPageType() == content::PAGE_TYPE_ERROR) {
    return base::Value(base::DictValue().Set("state", "error").Set("error",
        net::ErrorToString(net::MapCertStatusToNetError(entry->GetSSL().cert_status))));
  }
  return base::Value(base::DictValue().Set("state", "exception"));
}

// A shown page's rectangle in the Island's coordinates, as splitGeometry
// reports its cards; none for a tab the window isn't showing.
base::Value IslandRelativeBounds(BrowserWindowInterface* browser, content::WebContents* contents) {
  auto* view = BrowserView::GetBrowserViewForBrowser(browser);
  auto* island = view ? IslandViewIn(view) : nullptr;
  if (!island || contents->GetVisibility() != content::Visibility::VISIBLE) return base::Value();
  gfx::Rect bounds = contents->GetContainerBounds();
  bounds.Offset(-island->GetBoundsInScreen().OffsetFromOrigin());
  return base::Value(base::DictValue().Set("x", bounds.x()).Set("y", bounds.y())
      .Set("width", bounds.width()).Set("height", bounds.height()));
}

// Aggregate all default-profile windows before handing a snapshot to Sync.
// A restoring/switching window is not an empty inventory. Wait for it.
// protected_media.inc, included further down.
base::Value ProtectedMediaFor(BrowserWindowInterface* browser);

void PublishSyncTabs(Profile* profile) {
  auto* service = blanc::DesktopSyncService::ForProfile(profile);
  if (!service || SessionRestore::IsRestoring(profile)) return;
  base::ListValue tabs, groups;
  std::set<std::string> group_ids;
  size_t icon_count = 0;
  for (auto* owner : Owner::Live()) {
    if (owner->browser->GetProfile() != profile) continue;
    if (owner->space_busy || owner->space_expected) return;
    auto* model = owner->browser->GetTabStripModel();
    for (int i = 0; i < model->count(); ++i) {
      auto* tab = model->GetWebContentsAt(i);
      if (tab->GetBrowserContext()->IsOffTheRecord() || HasInheritedSandbox(tab) ||
          HasInheritedDocumentPolicy(tab) ||
          tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) continue;
      const GURL& url = tab->GetLastCommittedURL();
      if (!url.SchemeIsHTTPOrHTTPS() || url.has_username() || url.has_password()) continue;
      auto group = model->SupportsTabGroups() ? model->GetTabGroupForTab(i) : std::nullopt;
      std::string icon;
      if (icon_count < 256) {
        icon = owner->TabFavicon(sessions::SessionTabHelper::IdForTab(tab).id(), tab);
        if (icon.size() > 8192) icon.clear();
        if (!icon.empty()) ++icon_count;
      }
      tabs.Append(base::DictValue().Set("url", url.spec()).Set("id", TabIdentity(tab))
          .Set("favicon", NullableString(icon))
          .Set("title", base::UTF16ToUTF8(tab->GetTitle()))
          .Set("customTitle", CustomTabName(tab)).Set("private", false)
          .Set("pinned", TabPinned(model, i))
          .Set("groupId", group ? base::Value(group->ToString()) : base::Value()));
      if (group && group_ids.insert(group->ToString()).second) {
        const auto* visuals = GroupVisuals(model, *group);
        groups.Append(base::DictValue().Set("id", group->ToString())
            .Set("name", visuals ? base::UTF16ToUTF8(visuals->title()) : ""));
      }
    }
  }
  service->SetTabs(std::move(tabs), std::move(groups));
}

base::DictValue Snapshot(BrowserWindowInterface* browser, Owner* owner) {
  PublishSyncTabs(browser->GetProfile());
  if (auto* shared = DesktopSpaces::Get(browser->GetProfile())) shared->Refresh();
  owner->SyncActive();
  auto* model = browser->GetTabStripModel();
  auto* favorites = LoadedBookmarkModel(browser->GetProfile());
  std::set<int> live_tab_ids;
  base::ListValue tabs, capture_rows, display_shares;
  bool capture_audio = false, capture_video = false;
  auto capture_indicator = MediaCaptureDevicesDispatcher::GetInstance()->GetMediaStreamCaptureIndicator();
  for (int index = 0; index < model->count(); ++index) {
    auto* contents = model->GetWebContentsAt(index);
    MouseGestureTab::Install(contents);
    auto* audio = SiteMuteTab::Get(contents);
    auto& controller = contents->GetController();
    const int tab_id = sessions::SessionTabHelper::IdForTab(contents).id();
    live_tab_ids.insert(tab_id);
    const bool capturing_audio = capture_indicator->IsCapturingAudio(contents);
    const bool capturing_video = capture_indicator->IsCapturingVideo(contents);
    capture_audio |= capturing_audio; capture_video |= capturing_video;
    if (capturing_audio || capturing_video)
      capture_rows.Append(base::DictValue().Set("surfaceId", base::NumberToString(tab_id))
          .Set("host", contents->GetLastCommittedURL().GetHost()).Set("kind", "tab")
          .Set("audio", capturing_audio).Set("video", capturing_video));
    // A tab sharing a tab, a window or a screen (getDisplayMedia), as
    // shipping's displayShares: the chip is window-wide and the popover's row
    // goes to the sharing tab and stops the share. Chromium knows which kind
    // of surface, not its name.
    const bool sharing_tab = capture_indicator->IsCapturingTab(contents);
    const bool sharing_window = capture_indicator->IsCapturingWindow(contents);
    const bool sharing_screen = capture_indicator->IsCapturingDisplay(contents);
    if (sharing_tab || sharing_window || sharing_screen)
      display_shares.Append(base::DictValue().Set("shareId", base::NumberToString(tab_id))
          .Set("pending", false)
          .Set("origin", url::Origin::Create(contents->GetLastCommittedURL()).Serialize())
          .Set("surfaceLabel", base::Value())
          .Set("surfaceKind", sharing_screen ? "screen" : sharing_window ? "window" : "tab")
          .Set("computerAudio", false)
          .Set("tabId", base::NumberToString(tab_id)));
    // Favorite state follows the committed document, never the virtual or
    // pending URL, so a typed address is not reported as saved before it lands.
    const GURL& committed = contents->GetPrimaryMainFrame()->GetLastCommittedURL();
    const auto group = model->SupportsTabGroups() ? model->GetTabGroupForTab(index)
                                                  : std::nullopt;
    tabs.Append(base::DictValue()
                    .Set("id", tab_id)
                    .Set("url", contents->GetVisibleURL() == GURL("chrome://newtab/") ||
                                  IsRegularStartPage(contents->GetLastCommittedURL())
                              ? "blanc://newtab/"
                              : IsFavoritesPage(contents->GetVisibleURL()) ? "blanc://bookmarks/"
                              : contents->GetVisibleURL().spec())
                    .Set("committedUrl", committed.spec())
                    .Set("viewBounds", IslandRelativeBounds(browser, contents))
                    .Set("searchDocumentId", base::NumberToString(contents->GetPrimaryMainFrame()->GetNavigationId()))
                    .Set("title", CustomTabName(contents).empty() ? base::UTF16ToUTF8(contents->GetTitle()) : CustomTabName(contents))
                    .Set("pageTitle", CustomTabName(contents).empty() ? base::Value() : base::Value(base::UTF16ToUTF8(contents->GetTitle())))
                    .Set("rendererLive", contents->GetPrimaryMainFrame()->IsRenderFrameLive())
                    .Set("asleep", TabAsleep(contents))
                    // /reader is Chromium's Reading Mode (owner, 2026-11-02): shown
                    // for the tab in front, as shipping's readerActive.
                    .Set("readerActive", contents == model->GetActiveWebContents() &&
                        read_anything::ReadAnythingEntryPointController::IsUIShowing(browser))
                    .Set("blockedCount", blanc::ShieldBlockedCount(contents))
                    .Set("certificate", CertificateState(contents))
                    .Set("adblockExcepted", blanc::BlockingSiteExcepted(browser->GetProfile(), committed))
                    .Set("favicon", NullableString(owner->TabFavicon(tab_id, contents)))
                    .Set("bookmarked", favorites && IsFavoritable(committed) &&
                                           favorites->IsBookmarked(committed))
                    .Set("pageBg", contents == model->GetActiveWebContents()
                        ? owner->page_tint : "")
                    .Set("isLoading", contents->IsLoading())
                    .Set("waking", contents->WasDiscarded() && contents->IsLoading())
                    .Set("canSend", !contents->GetBrowserContext()->IsOffTheRecord() &&
                        !HasInheritedDocumentPolicy(contents) && committed.SchemeIsHTTPOrHTTPS())
                    .Set("canDuplicate", !controller.GetPendingEntry() &&
                        !contents->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll) &&
                        chrome::CanDuplicateTabAt(browser, index))
                    .Set("canGoBack", controller.CanGoBack())
                    .Set("canGoForward", controller.CanGoForward())
                    .Set("pinned", TabPinned(model, index))
                    .Set("pinnedHomeUrl", NullableString(PinnedHome(contents)))
                    .Set("pinnedHome", base::DictValue()
                        .Set("canReturn", TabPinned(model, index) && !PinnedHome(contents).empty() &&
                            !GURL(PinnedHome(contents)).SchemeIsFile() && PinnedHome(contents) != contents->GetVisibleURL().spec())
                        .Set("canSet", TabPinned(model, index) && ValidPinnedHome(contents->GetVisibleURL()) &&
                            !controller.GetPendingEntry() && PinnedHome(contents) != contents->GetVisibleURL().spec()))
                    // Electron reads the same two signals from its WebContents.
                    .Set("muted", audio->ShownMuted())
                    .Set("audioMuted", contents->IsAudioMuted())
                    .Set("audioGuarded", audio->Guarded())
                    .Set("siteMuted", AudioHost(contents).empty() ? base::Value() : base::Value(audio->SiteMuted()))
                    .Set("audible", contents->IsCurrentlyAudible())
                    .Set("capture", base::DictValue().Set("audio", capturing_audio).Set("video", capturing_video))
                    .Set("capturing", capturing_audio || capturing_video)
                    // A private tab may sit in an ordinary window (D1).
                    .Set("private", contents->GetBrowserContext()->IsOffTheRecord())
                    .Set("groupId", group ? base::Value(group->ToString()) : base::Value()));
  }
  owner->PruneFaviconCache(live_tab_ids);
  // Blanc's TabGroup records: {id, name, collapsed}, in cluster order.
  base::ListValue groups;
  for (const auto& group : GroupsInOrder(model)) {
    const auto* visuals = GroupVisuals(model, group);
    groups.Append(base::DictValue()
                      .Set("id", group.ToString())
                      .Set("name", visuals ? base::UTF16ToUTF8(visuals->title()) : "")
                      .Set("color", visuals ? GroupColor(visuals->color()) : "")
                      .Set("collapsed", visuals ? visuals->is_collapsed() : false));
  }
  base::ListValue persistent_splits;
  // Live UI metadata is independent of persistence admission (including private
  // windows, loading documents and unload-sensitive forms).
  UpdatePersistentSplitFocus(browser);
  for (int i = 0; i < model->count(); ++i) {
    const auto id = model->GetSplitForTab(i);
    if (!id) continue;
    const auto* data = model->GetSplitData(*id);
    const auto range = data->GetIndexRange();
    if (i != static_cast<int>(range.start()) || range.length() != 2 ||
        data->visual_data()->split_layout() != split_tabs::SplitTabLayout::kSideBySide) continue;
    base::ListValue members;
    int focus = -1;
    bool valid = true;
    for (int j = range.start(); j < static_cast<int>(range.end()); ++j) {
      auto* tab = model->GetWebContentsAt(j);
      auto* state = static_cast<PersistentSplitData*>(tab->GetUserData(kPersistentSplitKey));
      if (!state) { valid = false; break; }
      if (state->focused) { if (focus >= 0) { valid = false; break; } focus = j - range.start(); }
      members.Append(sessions::SessionTabHelper::IdForTab(tab).id());
    }
    if (!valid || focus < 0) continue;
    const double ratio = data->visual_data()->split_ratio();
    auto split = base::DictValue()
        .Set("id", "split-" + base::NumberToString(persistent_splits.size()))
        .Set("layout", base::DictValue().Set("kind", "columns")
            .Set("widths", base::ListValue().Append(ratio).Append(1 - ratio)))
        .Set("focusedIndex", focus).Set("focusedTabId", members[focus].Clone());
    split.Set("tabIds", std::move(members));
    persistent_splits.Append(std::move(split));
  }
  const int main_index = owner->MainIndex();
  auto* active = main_index >= 0 ? model->GetWebContentsAt(main_index) : nullptr;
  auto* focused = model->GetActiveWebContents();
  // Focus inside a Glance over a split is the Glance tab's.
  if (owner->overlay_focused) focused = owner->CommandTarget();
  base::Value active_id =
      active ? base::Value(sessions::SessionTabHelper::IdForTab(active).id())
             : base::Value();
  auto* browser_view = BrowserView::GetBrowserViewForBrowser(browser);
  // Chromium 157 exposes the concrete Views container only through this
  // accessor. The prototype reparents that view; the new generic interface
  // does not expose view ownership or the toolbar model.
  auto* extensions = browser_view && browser_view->toolbar()
      ? browser_view->toolbar()->extensions_container_for_testing() : nullptr;
  const int extension_width = extensions ? 26 : 0;
  const auto visual_theme = blanc::GetVisualTheme(browser->GetProfile()->GetOriginalProfile()->GetPrefs());
  return base::DictValue()
      .Set("blockerHealth", blanc::BlockerHealth())
      .Set("installedTheme", InstalledTheme(browser->GetProfile()))
      .Set("splitGeometry", owner->split_geometry.Clone())
      .Set("glanceFrame", g_browser_process->local_state()->GetDict(kGlanceFramePref).empty()
          ? base::Value() : base::Value(g_browser_process->local_state()->GetDict(kGlanceFramePref).Clone()))
      .Set("spaceName", owner->space_name)
      .Set("linkRoute", SiteLinkRoute(browser, model->GetActiveWebContents()))
      .Set("spaceAutosaveError", owner->space_error)
      .Set("spaceBusy", owner->space_busy)
      .Set("spaceWindowIdentity", WindowIdentity(browser))
      .Set("initialWindowSaved", owner->initial_window_saved)
      .Set("initialWindowSaveFailed", owner->initial_window_save_failed)
      .Set("extensionsWidth", extension_width)
      .Set("tabs", std::move(tabs))
      .Set("activeTabId", std::move(active_id))
      .Set("searchSelectionEpoch", base::NumberToString(owner->search_selection_epoch))
      .Set("groups", std::move(groups))
      .Set("splits", std::move(persistent_splits))
      .Set("closed", ClosedEntries(browser->GetProfile()))
      .Set("glanceTabId", owner->glance_reference >= 0 ? base::Value(owner->glance_reference)
          : owner->overlay_glance >= 0 ? base::Value(owner->overlay_glance) : base::Value())
      .Set("glanceArea", OverlayGlanceArea(owner))
      .Set("glanceStack", OverlayGlanceStack(owner))
      .Set("focusedTabId", focused ? base::Value(sessions::SessionTabHelper::IdForTab(focused).id()) : base::Value())
      .Set("verticalTabsTextSize", owner->browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetString(kVerticalTabsTextSizePref))
      .Set("tabLayout", owner->vertical ? "vertical" : "island")
      // Hover-open (F1) asks for both: the setting, and whether this window
      // is the one in front, as shipping's islandHoverEligible does.
      .Set("islandHoverOpen", browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetBoolean(kIslandHoverOpenPref))
      .Set("islandApproachSwell", browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetBoolean(kIslandApproachSwellPref))
      .Set("appIcon", browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetString(kAppIconPref))
      .Set("islandSize", owner->strip_height == 84 ? "extra-large" : owner->strip_height == 76 ? "large" : "default")
      // The shared TabsSnapshot contract still requires this field. Both
      // values of the retired profile preference now use site icons.
      .Set("islandTabIcons", true)
      .Set("islandTabIndicators", IslandTabIndicators(browser->GetProfile()))
      .Set("searchPriorityResults", browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetBoolean(kSearchPriorityResultsPref))
      .Set("visualTheme", std::string(blanc::VisualThemeId(visual_theme)))
      .Set("surfaceStyle", blanc::LegacySurfaceStyle(visual_theme))
      .Set("miniWindow", IsMiniWindow(browser))
      .Set("nativeWindowId", browser->GetSessionID().id())
      .Set("windowBounds", [&] {const auto b=browser->GetWindow()->GetBounds();return base::DictValue().Set("x",b.x()).Set("y",b.y()).Set("width",b.width()).Set("height",b.height());}())
      .Set("windowActive", WindowActive(owner))
      // The browser window itself, which page focus and extension popups need.
      .Set("browserWindowActive", browser->GetWindow() && browser->GetWindow()->IsActive())
      // The Island in its own window (native glass on macOS).
      .Set("islandWindow", owner && owner->view && owner->view->GetWidget() && BrowserViewFor(owner) &&
                               owner->view->GetWidget() != BrowserViewFor(owner)->GetWidget())
      // Auto-hide (F1): the strip draws its covered state and the how-to tip.
      .Set("islandAutoHide", base::DictValue()
          .Set("enabled", AutoHideOn(owner))
          .Set("style", AutoHideStyle(owner))
          .Set("floating", IslandFloating(owner))
          .Set("revealed", owner->autohide_revealed)
          // The floating pill's frame is clamped to the window, as shipping's.
          .Set("windowHeight", BrowserViewFor(owner) ? BrowserViewFor(owner)->height() : 0)
          .Set("stripHidden", StripHiddenFor(owner))
          .Set("introducing", owner->autohide_intro.IsRunning()))
      .Set("verticalTabsWidth", owner->vertical && BrowserViewFor(owner) ? RailWidth(BrowserViewFor(owner)) : owner->rail_width)
      .Set("verticalTabsPreferredWidth", owner->rail_width)
      .Set("verticalTabsMinWidth", 200).Set("verticalTabsMaxWidth", 360)
      .Set("verticalTabsDefaultWidth", 248)
      .Set("adblockEnabled", blanc::BlockerAvailable() && blanc::BlockingEnabled(browser->GetProfile()))
      .Set("captureChip", base::DictValue().Set("audio", capture_audio).Set("video", capture_video))
      .Set("capturePopover", base::DictValue().Set("rows", std::move(capture_rows)))
      .Set("displayShares", std::move(display_shares))
      // The protected-video notice for the current tab (protected_media.inc).
      .Set("protectedMedia", ProtectedMediaFor(browser));
}

// Only the bundled top-level start page gets this scoped profile bridge.
// It also watches the bookmark model so a page left open re-lists Favorites
// after the Island, Chromium's manager or a late favicon load changes them,
// and TopSites so recent sites follow history (including /clear) the same way.
#include "blanc/browser/ui/billboard_clock_settings.inc"
#include "blanc/browser/ui/start_page_import.inc"
#include "blanc/browser/ui/start_page_pins.inc"
#include "blanc/browser/ui/start_page_pin_menu.inc"
#include "blanc/browser/ui/first_run.inc"
#include "blanc/browser/ui/tab_import.inc"
#include "blanc/browser/ui/tab_import_runner.inc"
#include "blanc/browser/ui/tab_import_controller.inc"
#include "blanc/browser/ui/telemetry.inc"

// Process-wide launch window, shared by every Start Page WebContents.
const base::TimeTicks kLaunchSunriseStartedAt = base::TimeTicks::Now();
struct LaunchSunriseState {
  base::TimeTicks start = kLaunchSunriseStartedAt;
  bool spent = false;
  std::vector<base::WeakPtr<content::WebContents>> asked;
};
LaunchSunriseState& LaunchSunrise() {
  static base::NoDestructor<LaunchSunriseState> state;
  return *state;
}
constexpr char kPatronCalloutDismissedAtPref[] = "blanc.start.patron_callout_dismissed_at";
// Blanc Patron. The record is kept so a Patron stays one (the licence itself
// moved with them); 2.0 has no screen yet to enter or check a licence again.
// The key is never logged, and no page is told it.
constexpr char kPatronPref[] = "blanc.patron";
bool PatronActive() {
  auto* local = g_browser_process->local_state();
  if (!local->FindPreference(kPatronPref)) return false;
  const auto& record = local->GetDict(kPatronPref);
  const auto* kind = record.FindString("kind");
  if (!kind) return false;
  if (*kind == "founding" || *kind == "lifetime") return true;
  const auto* status = record.FindString("lastStatus");
  const double checked = record.FindDouble("lastValidatedAt").value_or(0);
  const double age = base::Time::Now().InMillisecondsFSinceUnixEpoch() - checked;
  return *kind == "subscription" && status && *status == "granted" && checked > 0 &&
         age <= record.FindDouble("graceMs").value_or(0);
}
constexpr char kLaunchSunrisePref[] = "blanc.start.launch_sunrise";
// The Start Page's Blancmail card (F35-20/21): open, or minimized to its pill,
// device-local as shipping's blancmailPromoMinimized. It can't be closed.
constexpr char kBlancmailPromoMinimizedPref[] = "blanc.start.blancmail_promo_minimized";
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
// The suite's reset turns the card off, as shipping's test hook does, so other
// Start Page scenarios keep their lower-left corner; F35-20/21 bring it back.
bool& BlancmailPromoTestOff() {
  static bool off = false;
  return off;
}
#endif

class NewTabHandler : public content::WebUIMessageHandler,
                      public bookmarks::BaseBookmarkModelObserver,
                      public history::HistoryServiceObserver,
                      public history::TopSitesObserver,
                      public blanc::DesktopSyncService::Observer {
 public:
  void RegisterMessages() override {
    web_ui()->RegisterMessageCallback("blancNewTab",
        base::BindRepeating(&NewTabHandler::Handle, base::Unretained(this)));
  }
  void OnJavascriptDisallowed() override {
    weak_factory_.InvalidateWeakPtrs();
    bookmark_observation_.Reset();
    sync_observation_.Reset();
    top_sites_observation_.Reset();
    favicon_subscription_ = {};
    history_observation_.Reset();
    top_sites_.reset();
    pin_favicon_tracker_.TryCancelAll();
    top_sites_icon_tracker_.TryCancelAll();
    top_sites_history_tracker_.TryCancelAll();
    InvalidatePinIcons();
    pins_pref_observer_.Reset();
    pins_observing_ = false;
    clock_pref_observer_.Reset();
    clock_observing_ = false;
    layout_pref_observer_.Reset();
    layout_observing_ = false;
    widgets_pref_observer_.Reset();
    widgets_observing_ = false;
    patron_observer_.Reset();
    patron_observing_ = false;
  }

 private:
  void OnSyncEvent(const std::string& event, const std::string&) override {
    if (event == "remote" || event == "account" || event == "status") {
      Notify("remoteTabs");
      Notify("sentItems");
    }
  }
  bool IsStartPage() {
    // WebContents returns the virtual chrome://newtab/ URL after rewriting.
    // Authorize against the actual committed top-level document instead.
    auto* frame = web_ui()->GetRenderFrameHost();
    auto* profile = Profile::FromWebUI(web_ui());
    if (!profile || !frame || frame != web_ui()->GetWebContents()->GetPrimaryMainFrame())
      return false;
    const bool primary_private = profile->IsIncognitoProfile() && profile->IsPrimaryOTRProfile();
    const GURL& committed = frame->GetLastCommittedURL();
    // Do not allow Guest or other off-the-record contexts to impersonate a
    // regular Start Page, even with its exact trusted URL.
    return primary_private ? committed == GURL("chrome://blanc-prototype/pages/newtab.html?private=1")
                           : !profile->IsOffTheRecord() && IsRegularStartPage(committed);
  }
  void Reply(const std::string& id, bool success, base::Value value) {
    top_sites_pages_.erase(id);
    if (!IsStartPage() || !IsJavascriptAllowed()) return;
    web_ui()->CallJavascriptFunctionUnsafe("blancNewTabReply", base::Value(id),
                                          base::Value(success), value);
  }
  // BaseBookmarkModelObserver: every structural change funnels here. The page
  // coalesces bursts; this only tells it that Favorites may have changed.
  void BookmarkModelChanged() override {
    InvalidatePinIcons();
    Notify("bookmarks");
    Notify("pins");
  }
  void BookmarkNodeFaviconChanged(const bookmarks::BookmarkNode* node) override {
    Notify("bookmarks");
    auto* profile = Profile::FromWebUI(web_ui());
    if (!node || !node->is_url() || !profile || profile->IsOffTheRecord()) return;
    auto* prefs = profile->GetPrefs();
    if (!prefs || !prefs->FindPreference(kStartPagePinsPref)) return;
    const auto pins = SanitizeStartPins(prefs->GetList(kStartPagePinsPref));
    for (const auto& pin : pins) {
      if (*pin.GetDict().FindString("url") == node->url().spec()) {
        InvalidatePinIcons();
        Notify("pins");
        break;
      }
    }
  }
  void BookmarkModelBeingDeleted() override {
    bookmark_observation_.Reset();
    InvalidatePinIcons();
    Notify("pins");
  }
  void OnURLVisited(history::HistoryService*, const history::VisitedURLInfo&) override {
    ++top_sites_generation_;
    InvalidatePinIcons();
    Notify("pins");
    Notify("topSites");
  }
  void OnHistoryDeletions(history::HistoryService*, const history::DeletionInfo&) override {
    ++top_sites_generation_;
    InvalidatePinIcons();
    Notify("topSitesInvalidated");
    Notify("pinIconsInvalidated");
    Notify("pins");
  }
  void HistoryServiceBeingDeleted(history::HistoryService*) override {
    ++top_sites_generation_;
    favicon_subscription_ = {};
    history_observation_.Reset();
    InvalidatePinIcons();
    Notify("topSitesInvalidated");
    Notify("pinIconsInvalidated");
    Notify("pins");
  }
  // TopSitesObserver: TopSites re-queries after history deletions, so this is
  // how an open start page learns that /clear (or Chromium's own history
  // manager) emptied its recent sites.
  void TopSitesLoaded(history::TopSites*) override {}
  void TopSitesChanged(history::TopSites*, ChangeReason) override { ++top_sites_generation_; Notify("topSites"); }
  void Notify(const char* kind) {
    if (!IsStartPage() || !IsJavascriptAllowed()) return;
    web_ui()->CallJavascriptFunctionUnsafe("blancNewTabEvent", base::Value(kind));
  }
  void Answer(const std::string& id, base::Value value) { Reply(id, true, std::move(value)); }
  void AnswerDefaultBrowser(const std::string& id, shell_integration::DefaultWebClientState state) {
    NoteDefaultBrowser(state);
    TelemetryNoteDefault(state);
    Reply(id, true, DefaultBrowserStatus(state));
    Notify("checklist");
  }
  void AnswerChecklist(const std::string& id, shell_integration::DefaultWebClientState state) {
    NoteDefaultBrowser(state);
    TelemetryNoteDefault(state);
    Reply(id, true, MigrationChecklist(Profile::FromWebUI(web_ui())));
  }
  void Handle(const base::ListValue& message) {
    if (!IsStartPage() || message.size() != 3 || !message[0].is_string() ||
        !message[1].is_string() || !message[2].is_list()) return;
    AllowJavascript();
    const std::string id = message[0].GetString();
    const std::string method = message[1].GetString();
    const auto& args = message[2].GetList();
    auto* contents = web_ui()->GetWebContents();
    auto* profile = Profile::FromWebUI(web_ui());
    if ((method == "remoteDevices" || method == "sentItems") && args.empty()) {
      auto* service = blanc::DesktopSyncService::ForProfile(profile);
      if (!service) { Reply(id, true, base::Value(base::ListValue())); return; }
      if (!sync_observation_.IsObserving()) sync_observation_.Observe(service);
      service->Call(method == "sentItems" ? "sync.listSentToThisDevice" : "sync.listRemoteDevices", "[]", base::BindOnce(
          [](base::WeakPtr<NewTabHandler> self, std::string id, bool ok, const std::string& json) {
            if (!self) return;
            auto value = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC) : std::nullopt;
            self->Reply(id, value.has_value(), value ? std::move(*value) : base::Value("Sync unavailable"));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if ((method == "openSent" || method == "dismissSent") && args.size() == 1 &&
        args[0].is_string() && !args[0].GetString().empty() && args[0].GetString().size() <= 128) {
      auto* service = blanc::DesktopSyncService::ForProfile(profile);
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      if (!service || !browser || browser->GetProfile() != profile || profile->IsOffTheRecord()) {
        Reply(id, true, base::Value(false)); return;
      }
      service->Call("sync.hideSentItem", base::WriteJson(args).value_or("[]"), base::BindOnce(
          [](base::WeakPtr<NewTabHandler> self, std::string id, bool open,
             bool ok, const std::string& json) {
            if (!self) return;
            auto value = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC) : std::nullopt;
            bool done = value && value->is_dict();
            if (done && open) {
              const auto* address = value->GetDict().FindString("url");
              const GURL url(address ? *address : "");
              auto* contents = self->web_ui()->GetWebContents();
              auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
              auto* profile = Profile::FromWebUI(self->web_ui());
              done = url.SchemeIsHTTPOrHTTPS() && browser && browser->GetProfile() == profile &&
                     !profile->IsOffTheRecord() && chrome::AddAndReturnTabAt(browser, url, -1, true);
            }
            if (!self) return;
            self->Notify("sentItems");
            self->Reply(id, true, base::Value(done));
          }, weak_factory_.GetWeakPtr(), id, method == "openSent"));
      return;
    }
    // Resolve only the requesting Start Page's own browser and profile.
    if ((method == "groupsRead" && args.empty()) ||
        (method == "focusGroup" && args.size() == 1 && args[0].is_string())) {
      if (profile->IsOffTheRecord()) {
        if (method == "groupsRead") Reply(id, true, base::Value(base::ListValue()));
        else Reply(id, true, base::Value(false));
        return;
      }
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      auto* model = browser ? browser->GetTabStripModel() : nullptr;
      if (!browser || browser->GetProfile() != profile || !model) {
        Reply(id, false, base::Value("Start Page groups unavailable")); return;
      }
      if (method == "groupsRead") {
        base::ListValue groups;
        for (const auto& group : GroupsInOrder(model)) {
          const auto* visuals = GroupVisuals(model, group);
          const auto* group_model = model->group_model();
          const auto* native_group = group_model ? group_model->GetTabGroup(group) : nullptr;
          if (!visuals || !native_group) continue;
          const gfx::Range range = native_group->ListTabs();
          if (range.is_empty()) continue;
          groups.Append(base::DictValue().Set("id", group.ToString())
              .Set("name", base::UTF16ToUTF8(visuals->title()))
              .Set("color", GroupColor(visuals->color()))
              .Set("count", static_cast<int>(range.length())));
        }
        Reply(id, true, base::Value(std::move(groups))); return;
      }
      // Require an active, visible, non-minimized owning window. Recheck
      // after group notifications: they may synchronously destroy/move tabs.
      auto* view = BrowserView::GetBrowserViewForBrowser(browser);
      auto* widget = view ? view->GetWidget() : nullptr;
      if (model->GetActiveWebContents() != contents || !widget ||
          !widget->IsActive() || !widget->IsVisible() || widget->IsMinimized()) {
        Reply(id, true, base::Value(false)); return;
      }
      const std::string group_id = args[0].GetString();
      if (group_id.empty() || group_id.size() > 128) {
        Reply(id, true, base::Value(false)); return;
      }
      const auto group = FindGroup(model, group_id);
      const auto* group_model = model->group_model();
      const auto* native_group = group && group_model ? group_model->GetTabGroup(*group) : nullptr;
      const auto* visuals = group ? GroupVisuals(model, *group) : nullptr;
      if (!group || !native_group || !visuals || native_group->ListTabs().is_empty()) {
        Reply(id, true, base::Value(false)); return;
      }
      const auto weak_self = weak_factory_.GetWeakPtr();
      const auto weak_contents = contents->GetWeakPtr();
      if (visuals->is_collapsed()) model->ChangeTabGroupVisuals(*group,
          tab_groups::TabGroupVisualData(visuals->title(), visuals->color(), false));
      if (!weak_self || !weak_contents) return;
      auto* again = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(weak_contents.get());
      if (!again || again != browser || again->GetProfile() != profile) {
        weak_self->Reply(id, true, base::Value(false)); return;
      }
      auto* current_model = again->GetTabStripModel();
      auto* current_view = BrowserView::GetBrowserViewForBrowser(again);
      auto* current_widget = current_view ? current_view->GetWidget() : nullptr;
      if (!current_model || current_model->GetActiveWebContents() != weak_contents.get() ||
          !current_widget || !current_widget->IsActive() || !current_widget->IsVisible() ||
          current_widget->IsMinimized()) {
        weak_self->Reply(id, true, base::Value(false)); return;
      }
      const auto current_group = FindGroup(current_model, group_id);
      const auto* current_groups = current_model->group_model();
      const auto* current = current_group && current_groups ? current_groups->GetTabGroup(*current_group) : nullptr;
      const auto* current_visuals = current_group ? GroupVisuals(current_model, *current_group) : nullptr;
      if (!current || !current_visuals || current_visuals->is_collapsed() ||
          current->ListTabs().is_empty()) {
        weak_self->Reply(id, true, base::Value(false)); return;
      }
      current_model->ActivateTabAt(static_cast<int>(current->ListTabs().start()));
      if (weak_self) weak_self->Reply(id, true, base::Value(true));
      return;
    }
    if (method == "installedTheme" && args.size() == 1 && args[0].is_string()) {
      // The private Start Page never receives a regular-profile wallpaper.
      if (profile->IsOffTheRecord()) { Reply(id, true, base::Value(base::DictValue())); return; }
      auto theme = InstalledTheme(profile);
      const auto* theme_id = theme.FindString("id");
      if (args[0].GetString() == (theme_id ? *theme_id : "")) Reply(id, true, base::Value());
      else Reply(id, true, base::Value(InstalledTheme(profile, true)));
      return;
    }
    // The Electron profile importer's wallpaper choices, waiting for this
    // profile's Start Page (start_page_import.inc). Never a private page.
    if (method == "importRead" && args.empty()) {
      auto waiting = profile->IsOffTheRecord() ? std::nullopt : PendingStartPageImport(profile);
      if (!waiting) { Reply(id, true, base::Value()); return; }
      const bool image = waiting->FindBool("image").value_or(false);
      base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
          base::BindOnce(&ReadStartPageImportImage, image ? profile->GetPath() : base::FilePath()),
          base::BindOnce([](base::WeakPtr<NewTabHandler> self, std::string id, base::DictValue waiting, std::string image) {
            if (!self) return;
            const auto* wallpaper = waiting.FindDict("wallpaper");
            auto reply = base::DictValue().Set("wallpaper", wallpaper ? wallpaper->Clone() : base::DictValue());
            if (!image.empty()) reply.Set("image", std::move(image));
            self->Reply(id, true, base::Value(std::move(reply)));
          }, weak_factory_.GetWeakPtr(), id, std::move(*waiting)));
      return;
    }
    if (method == "importDone" && args.empty()) {
      if (!profile->IsOffTheRecord()) ClearStartPageImport(profile);
      Reply(id, true, base::Value(true)); return;
    }
    if ((method == "layoutRead" && args.empty()) ||
        ((method == "layoutWrite" || method == "layoutInitialize") &&
         args.size() == 1 && args[0].is_string())) {
      auto* prefs = profile->GetOriginalProfile()->GetPrefs();
      constexpr char kLayout[] = "blanc.prototype.start_layout";
      if (!prefs || !prefs->FindPreference(kLayout)) {
        Reply(id, false, base::Value("Start Page layout unavailable")); return;
      }
      if (!layout_observing_) {
        layout_pref_observer_.Init(prefs);
        layout_pref_observer_.Add(kLayout, base::BindRepeating(
            &NewTabHandler::LayoutChanged, base::Unretained(this)));
        layout_observing_ = true;
      }
      if (method != "layoutRead") {
        const auto& value = args[0].GetString();
        const bool valid = value == "billboard" || value == "ledger" ||
                           value == "shelf" || value == "tally";
        // Only a regular page may migrate its old local preference, and only
        // while no shared preference exists. Explicit changes work in private
        // just like the shipping Start Page's shared appearance setting.
        const bool initialize = method == "layoutInitialize";
        if (valid && (!initialize || (!profile->IsOffTheRecord() &&
                                      prefs->GetString(kLayout).empty()))) {
          prefs->SetString(kLayout, value);
          prefs->CommitPendingWrite();
        }
      }
      Reply(id, true, base::Value(prefs->GetString(kLayout))); return;
    }
    // The Island's band continues this page's wallpaper (owner, 2026-11-13).
    // The page sends the computed background of each layer it paints; only
    // known fields of bounded size reach the Island host. The reply is the
    // band (and vertical-tab rail) the page lays its wallpaper out under.
    if (method == "islandBackdrop" && args.size() == 1 && args[0].is_dict()) {
      const auto& in = args[0].GetDict();
      const auto number = [](const base::Value* value, double low, double high) -> std::optional<double> {
        if (!value || !(value->is_int() || value->is_double())) return std::nullopt;
        const double got = value->GetDouble();
        if (!std::isfinite(got) || got < low || got > high) return std::nullopt;
        return got;
      };
      const auto zoom = number(in.Find("zoom"), 0.25, 5);
      const auto width = number(in.Find("width"), 1, 20000);
      const auto height = number(in.Find("height"), 1, 20000);
      const auto* layers = in.FindList("layers");
      std::optional<base::DictValue> spec;
      if (zoom && width && height && layers && !layers->empty() && layers->size() <= 4) {
        base::ListValue copies;
        for (const auto& item : *layers) {
          const auto* layer = item.GetIfDict();
          const auto opacity = layer ? number(layer->Find("opacity"), 0, 1) : std::nullopt;
          if (!opacity) break;
          base::DictValue copy;
          for (const char* field : {"color", "image", "size", "position", "repeat"}) {
            const auto* text = layer->FindString(field);
            if (!text || text->size() > 4096) break;
            copy.Set(field, *text);
          }
          if (copy.size() != 5) break;
          copy.Set("opacity", *opacity);
          copy.Set("fade", layer->FindBool("fade").value_or(false));
          copies.Append(std::move(copy));
        }
        if (copies.size() == layers->size()) {
          spec = base::DictValue().Set("zoom", *zoom).Set("width", *width)
              .Set("height", *height).Set("layers", std::move(copies));
          // The launch Sunrise plays its sky over the page; the band plays
          // the same sky from when the page started it. Only a recent whole
          // millisecond start counts; anything else is dropped, never
          // refusing the wallpaper.
          const double now = base::Time::Now().InMillisecondsFSinceUnixEpoch();
          const auto sunrise_at = number(in.Find("sunriseAt"), now - 10000, now + 1000);
          if (sunrise_at && *sunrise_at == std::floor(*sunrise_at)) spec->Set("sunriseAt", *sunrise_at);
        }
      }
      int band = 0, rail = 0;
      IslandBackdrop(contents, spec ? &*spec : nullptr, &band, &rail);
      Reply(id, true, base::Value(base::DictValue().Set("band", band).Set("rail", rail))); return;
    }
    // The Start Page's optional widgets (V24, fork only). Billboard is the one
    // layout; a page that never chose widgets takes them from the profile's
    // old layout once, so nothing a person used goes away.
    if ((method == "widgetsRead" && args.empty()) ||
        (method == "widgetsWrite" && args.size() == 2 && args[0].is_string() && args[1].is_bool()) ||
        (method == "widgetsPlace" && args.size() == 2 && args[0].is_list() && args[1].is_list()) ||
        (method == "widgetsSize" && args.size() == 2 && args[0].is_string() && args[1].is_int()) ||
        (method == "widgetsShortcuts" && args.size() == 1 && args[0].is_int())) {
      constexpr char kWidgets[] = "blanc.start.widgets";
      // V26 (owner, 2026-11-13): no Blocked this week widget; a saved "chart"
      // is ignored and its card dropped from the columns.
      constexpr std::string_view kNames[] = {"favorites", "devices", "shortcuts"};
      auto* local = g_browser_process->local_state();
      if (!local || !local->FindPreference(kWidgets)) {
        Reply(id, false, base::Value("Start Page widgets unavailable")); return;
      }
      if (!widgets_observing_) {
        widgets_pref_observer_.Init(local);
        widgets_pref_observer_.Add(kWidgets, base::BindRepeating(
            &NewTabHandler::WidgetsChanged, base::Unretained(this)));
        widgets_observing_ = true;
      }
      if (!local->GetDict(kWidgets).FindInt("v")) {
        // First read: Ledger showed Favorites and other devices, Tally
        // Favorites (its chart is Billboard's line), Shelf a larger grid of
        // favorites.
        auto* prefs = profile->GetOriginalProfile()->GetPrefs();
        const std::string layout = prefs && prefs->FindPreference("blanc.prototype.start_layout")
            ? prefs->GetString("blanc.prototype.start_layout") : std::string();
        local->SetDict(kWidgets, base::DictValue().Set("v", 1)
            .Set("favorites", layout == "ledger" || layout == "tally" || layout == "shelf")
            .Set("devices", layout == "ledger")
            .Set("shortcuts", layout == "shelf")
            .Set("from", layout.empty() ? "billboard" : layout));
      }
      if (method == "widgetsWrite") {
        const auto& name = args[0].GetString();
        if (std::find(std::begin(kNames), std::end(kNames), name) == std::end(kNames)) {
          Reply(id, false, base::Value("Unknown Start Page widget")); return;
        }
        auto next = local->GetDict(kWidgets).Clone();
        next.Set(name, args[1].GetBool());
        // The old 6-or-12 switch sets the count it stood for.
        if (name == "shortcuts") next.Set("shortcutCount", args[1].GetBool() ? 12 : 6);
        local->SetDict(kWidgets, std::move(next));
        local->CommitPendingWrite();
      }
      // How many shortcut tiles Billboard shows, 1 to 12 (Customize's stepper).
      if (method == "widgetsShortcuts") {
        const int count = args[0].GetInt();
        if (count < 1 || count > 12) { Reply(id, false, base::Value("Shortcuts are 1 to 12")); return; }
        auto next = local->GetDict(kWidgets).Clone();
        next.Set("shortcutCount", count);
        next.Set("shortcuts", count == 12);
        local->SetDict(kWidgets, std::move(next));
        local->CommitPendingWrite();
      }
      // Where each card sits: a left and a right column, top to bottom, each
      // card once (Sent to this device included). Unknown or repeated names
      // are dropped; a card missing from both goes back to its default side.
      constexpr std::string_view kCards[] = {"favorites", "devices", "sent"};
      std::vector<std::string> cards(std::begin(kCards), std::end(kCards));
      const auto place = [&](const base::ListValue* left, const base::ListValue* right) {
        base::ListValue l, r;
        std::set<std::string> seen;
        const auto take = [&](const base::ListValue* from, base::ListValue& to) {
          if (!from) return;
          for (const auto& item : *from) {
            if (!item.is_string()) continue;
            const std::string& name = item.GetString();
            if (std::find(cards.begin(), cards.end(), name) == cards.end() || !seen.insert(name).second) continue;
            to.Append(name);
          }
        };
        take(left, l); take(right, r);
        for (const auto& card : cards) {
          if (seen.count(card)) continue;
          (card == "favorites" || card == "devices" ? l : r).Append(card);
        }
        return base::DictValue().Set("left", std::move(l)).Set("right", std::move(r));
      };
      // A scrolling card's height, one of the page's fixed sizes (in CSS
      // pixels), or 0 to fit its column again. Only cards that can scroll
      // inside (Favorites, other devices) take a size.
      constexpr int kSizes[] = {240, 360, 480, 600, 720};
      const auto sizable = [&](const std::string& card) {
        return card == "favorites" || card == "devices";
      };
      if (method == "widgetsSize") {
        const auto& card = args[0].GetString();
        const int size = args[1].GetInt();
        if (!sizable(card) || (size != 0 && std::find(std::begin(kSizes), std::end(kSizes), size) == std::end(kSizes))) {
          Reply(id, false, base::Value("Unknown card size")); return;
        }
        auto next = local->GetDict(kWidgets).Clone();
        auto sizes = next.FindDict("sizes") ? next.FindDict("sizes")->Clone() : base::DictValue();
        if (size) sizes.Set(card, size); else sizes.Remove(card);
        next.Set("sizes", std::move(sizes));
        local->SetDict(kWidgets, std::move(next));
        local->CommitPendingWrite();
      }
      if (method == "widgetsPlace") {
        auto next = local->GetDict(kWidgets).Clone();
        next.Set("place", place(&args[0].GetList(), &args[1].GetList()));
        local->SetDict(kWidgets, std::move(next));
        local->CommitPendingWrite();
      }
      base::DictValue out;
      const auto& saved = local->GetDict(kWidgets);
      for (const auto name : kNames) out.Set(name, saved.FindBool(name).value_or(false));
      {
        // A count saved by the stepper, else what the old switch stood for.
        const auto count = saved.FindInt("shortcutCount");
        out.Set("shortcutCount", count && *count >= 1 && *count <= 12 ? *count
                                 : saved.FindBool("shortcuts").value_or(false) ? 12 : 6);
      }
      const auto* saved_place = saved.FindDict("place");
      out.Set("place", place(saved_place ? saved_place->FindList("left") : nullptr,
                             saved_place ? saved_place->FindList("right") : nullptr));
      base::DictValue on_sizes;
      if (const auto* sizes = saved.FindDict("sizes"))
        for (const auto [card, value] : *sizes)
          if (sizable(card) && value.is_int() && std::find(std::begin(kSizes), std::end(kSizes), value.GetInt()) != std::end(kSizes))
            on_sizes.Set(card, value.GetInt());
      out.Set("sizes", std::move(on_sizes));
      Reply(id, true, base::Value(std::move(out))); return;
    }
    if ((method == "pinsList" && args.empty()) ||
        (method == "pinsPin" && args.size() == 2 && args[0].is_string() && args[1].is_string()) ||
        (method == "pinsUnpin" && args.size() == 1 && args[0].is_string())) {
      auto* prefs = profile->GetOriginalProfile()->GetPrefs();
      if (!prefs || !prefs->FindPreference(kStartPagePinsPref)) {
        Reply(id, false, base::Value("Start Page pins unavailable")); return;
      }
      if (!pins_observing_) {
        pins_pref_observer_.Init(prefs);
        pins_pref_observer_.Add(kStartPagePinsPref, base::BindRepeating(
            &NewTabHandler::PinsChanged, base::Unretained(this)));
        pins_observing_ = true;
      }
      auto pins = SanitizeStartPins(prefs->GetList(kStartPagePinsPref));
      if (method == "pinsList") {
        // Private windows deliberately do not consult any regular-profile
        // icon service or bookmark favicon accessor.
        if (profile->IsOffTheRecord() || pins.empty()) {
          Reply(id, true, base::Value(base::DictValue().Set("max", static_cast<int>(kStartPageMaxPins))
              .Set("pins", std::move(pins)))); return;
        }
        LoadPinFavicons(id, profile, pins); return;
      }
      if (profile->IsOffTheRecord()) {
        if (method == "pinsPin") Reply(id, true, base::Value(base::DictValue().Set("ok", false).Set("reason", "private")));
        else Reply(id, true, base::Value(false));
        return;
      }
      Reply(id, true, ChangeStartPin(prefs, method == "pinsPin", args[0].GetString(),
                                     method == "pinsPin" ? args[1].GetString() : std::string()));
      return;
    }
    // First run and Favorites import (F36, F30). A private Start Page never
    // shows the walkthrough, so it gets none of this.
    if (!profile->IsOffTheRecord()) {
      if (method == "firstRun" && args.empty()) {
        auto first_run = base::DictValue().Set("privacy", FirstRunPrivacy(profile))
            .Set("onboarding", OnboardingState(profile));
        // The importer's wallpaper choices wait for this profile's Start Page
        // (start_page_import.inc). Said here, on a request the page already
        // makes, so no page asks about an import that cannot exist (the
        // phones share this page and have no importer).
        if (PendingStartPageImport(profile)) first_run.Set("startPageImport", true);
        Reply(id, true, base::Value(std::move(first_run)));
        return;
      }
      if (method == "onboardingSet" && args.size() == 1 && args[0].is_dict()) {
        ApplyOnboardingSet(profile, args[0].GetDict());
        Reply(id, true, base::Value());
        return;
      }
      if (method == "completePrivacy" && args.size() == 1 && args[0].is_dict()) {
        CompleteFirstRunPrivacy(profile, args[0].GetDict(), base::BindOnce(
            [](base::WeakPtr<NewTabHandler> self, std::string id, bool completed) {
              if (completed) TelemetryLaunch();
              if (self) self->Reply(id, true, base::Value(base::DictValue().Set("completed", completed)));
            }, weak_factory_.GetWeakPtr(), id));
        return;
      }
      // Each layout that really rendered, once per session (F21). Private
      // pages report nothing.
      if (method == "layoutUsed" && args.size() == 1 && args[0].is_string()) {
        if (!profile->IsOffTheRecord()) TelemetryLayoutUsed(args[0].GetString());
        Reply(id, true, base::Value());
        return;
      }
      if ((method == "defaultBrowser" || method == "setDefaultBrowser") && args.empty()) {
        auto worker = base::MakeRefCounted<shell_integration::DefaultBrowserWorker>();
        auto done = base::BindOnce(&NewTabHandler::AnswerDefaultBrowser, weak_factory_.GetWeakPtr(), id);
        if (method == "defaultBrowser") worker->StartCheckIsDefault(std::move(done));
        else worker->StartSetAsDefault(std::move(done));
        return;
      }
      if (method == "whatsNew" && args.empty()) {
        Reply(id, true, WhatsNewState());
        return;
      }
      if (method == "patronCallout" && args.empty()) {
        // Every open Start Page, a background or preloaded one included,
        // hears when the pill is closed, as shipping broadcasts its status.
        if (!patron_observing_) {
          patron_observer_.Init(g_browser_process->local_state());
          patron_observer_.Add(kPatronCalloutDismissedAtPref,
              base::BindRepeating(&NewTabHandler::Notify, base::Unretained(this), "patronCallout"));
          patron_observing_ = true;
        }
        const double dismissed = g_browser_process->local_state()->GetInt64(kPatronCalloutDismissedAtPref);
        const double now = base::Time::Now().InMillisecondsSinceUnixEpoch();
        constexpr double snooze = 90.0 * 24 * 60 * 60 * 1000;
        const double until = dismissed > 0 && dismissed - now <= snooze && now - dismissed < snooze
            ? dismissed + snooze : 0;
        Reply(id, true, base::Value(base::DictValue().Set("active", PatronActive()).Set("snoozedUntil", until)));
        return;
      }
      if (method == "blancmailPromo" && args.empty()) {
        // Every open Start Page follows the card being minimized or opened in
        // another one, as shipping's status push does.
        if (!blancmail_promo_observing_) {
          blancmail_promo_observer_.Init(g_browser_process->local_state());
          blancmail_promo_observer_.Add(kBlancmailPromoMinimizedPref,
              base::BindRepeating(&NewTabHandler::Notify, base::Unretained(this), "blancmailPromo"));
          blancmail_promo_observing_ = true;
        }
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
        if (BlancmailPromoTestOff()) { Reply(id, true, base::Value()); return; }
#endif
        Reply(id, true, base::Value(base::DictValue().Set("minimized",
            g_browser_process->local_state()->GetBoolean(kBlancmailPromoMinimizedPref))));
        return;
      }
      if (method == "blancmailPromoMinimize" && args.size() == 1 && args[0].is_bool()) {
        g_browser_process->local_state()->SetBoolean(kBlancmailPromoMinimizedPref, args[0].GetBool());
        Reply(id, true, base::Value(true)); return;
      }
      if (method == "patronCalloutDismiss" && args.empty()) {
        g_browser_process->local_state()->SetInt64(kPatronCalloutDismissedAtPref,
            base::Time::Now().InMillisecondsSinceUnixEpoch());
        Reply(id, true, base::Value(true)); return;
      }
      if (method == "launchSunrise" && args.empty()) {
        auto& state = LaunchSunrise();
        bool play = false;
        const bool asked = std::ranges::any_of(state.asked,
            [contents](const auto& page) { return page.get() == contents; });
        if (!asked) {
          std::erase_if(state.asked, [](const auto& page) { return !page; });
          state.asked.push_back(contents->GetWeakPtr());
          if (!state.spent) {
            if (base::TimeTicks::Now() - state.start > base::Seconds(30)) state.spent = true;
            else if (g_browser_process->local_state()->GetBoolean(kLaunchSunrisePref) &&
                     !profile->IsOffTheRecord() &&
                     contents->GetVisibility() == content::Visibility::VISIBLE) {
              state.spent = true;
              play = true;
            }
          }
        }
        Reply(id, true, base::Value(play)); return;
      }
      if (method == "whatsNewDismiss" && args.empty()) {
        SaveWhatsNew(base::DictValue().Set("whatsNewVersion", ""));
        Reply(id, true, base::Value(true));
        return;
      }
      if (method == "checklist" && args.empty()) {
        if (!checklist_observing_) {
          checklist_observer_.Init(g_browser_process->local_state());
          for (const char* pref : {kChecklistProgressPref, kChecklistDismissedPref})
            checklist_observer_.Add(pref, base::BindRepeating(&NewTabHandler::ChecklistChanged, base::Unretained(this)));
          checklist_observing_ = true;
        }
        base::MakeRefCounted<shell_integration::DefaultBrowserWorker>()->StartCheckIsDefault(
            base::BindOnce(&NewTabHandler::AnswerChecklist, weak_factory_.GetWeakPtr(), id));
        return;
      }
      if (method == "checklistDismiss" && args.empty()) {
        g_browser_process->local_state()->SetBoolean(kChecklistDismissedPref, true);
        Reply(id, true, base::Value(true));
        Notify("checklist");
        return;
      }
      if (method == "browserSources" && args.empty()) {
        browser_import::ListSources(base::BindOnce(&NewTabHandler::Answer, weak_factory_.GetWeakPtr(), id));
        return;
      }
      if (method == "importBrowser" && args.size() == 1 && args[0].is_string()) {
        browser_import::ImportSource(profile->GetWeakPtr(), args[0].GetString(),
            base::BindOnce(&NewTabHandler::Answer, weak_factory_.GetWeakPtr(), id));
        return;
      }
      if (method == "importEntries" && args.size() == 1 && args[0].is_list()) {
        Reply(id, true, browser_import::ImportParsed(profile, args[0].GetList()));
        return;
      }
    }
    // The weekly blocked counter (shipping's blockedThisWeek, blockedByDay and
    // blockedBarHeights); private Start Pages show no counts, so get none.
    if (method == "blockedWeek" && args.empty()) {
      Reply(id, true, profile->IsOffTheRecord() ? base::Value() : base::Value(blanc::BlockedThisWeek(profile)));
      return;
    }
    if (profile->IsOffTheRecord()) {
      if (method == "topSites") {
        Reply(id, true, base::Value(base::ListValue())); return;
      }
      if (method == "bookmarks" && args.empty()) {
        auto* model = BookmarkModelFactory::GetForBrowserContext(profile->GetOriginalProfile());
        if (!model || !model->loaded()) { Reply(id, true, base::Value()); return; }
        // Never call GetFavicon here: it schedules loads in the regular
        // profile. The private renderer deliberately shows text initials.
        Reply(id, true, base::Value(ListFavorites(model, false))); return;
      }
      // Shipping shares only the explicit clock appearance setting; no
      // private visit or wallpaper data is written to the regular profile.
      if (method != "openIsland" && method != "openMahjong" && method != "openPaint" && method != "clockRead" && method != "clockWrite") {
        Reply(id, false, base::Value("Unavailable in private browsing")); return;
      }
    }
    if ((method == "clockRead" && args.empty()) ||
        (method == "clockWrite" && args.size() == 1 && args[0].is_dict())) {
      auto* prefs = profile->GetOriginalProfile()->GetPrefs();
      if (!prefs || !prefs->FindPreference(kBillboardClockPref)) {
        Reply(id, false, base::Value("Clock settings unavailable")); return;
      }
      if (!clock_observing_) {
        clock_pref_observer_.Init(prefs);
        clock_pref_observer_.Add(kBillboardClockPref, base::BindRepeating(
            &NewTabHandler::ClockChanged, base::Unretained(this)));
        clock_observing_ = true;
      }
      if (method == "clockWrite") {
        auto next = prefs->GetDict(kBillboardClockPref).Clone();
        auto update = SanitizeClockUpdate(args[0].GetDict());
        for (auto [key, value] : update) next.Set(key, value.Clone());
        if (!update.empty()) {
          prefs->SetDict(kBillboardClockPref, std::move(next));
          prefs->CommitPendingWrite();
        }
      }
      Reply(id, true, base::Value(prefs->GetDict(kBillboardClockPref).Clone()));
      return;
    }
    if (method == "bookmarks" && args.empty()) {
      auto* model = BookmarkModelFactory::GetForBrowserContext(profile);
      if (model && !bookmark_observation_.IsObserving())
        bookmark_observation_.Observe(model);
      // null tells the page the model is still loading; it retries.
      if (!model || !model->loaded()) { Reply(id, true, base::Value()); return; }
      Reply(id, true, base::Value(ListFavorites(model)));
      return;
    }
    if (method == "topSites") {
      int offset = 0, limit = 48;
      if (!args.empty()) {
        if (args.size() != 2 || !args[0].is_int() || !args[1].is_int() ||
            args[0].GetInt() < 0 || args[0].GetInt() > 5000 || args[1].GetInt() < 1 || args[1].GetInt() > 48) {
          Reply(id, false, base::Value("Invalid Top Sites page")); return;
        }
        offset = args[0].GetInt(); limit = args[1].GetInt();
      }
      top_sites_pages_[id] = {offset, limit};
      auto sites = TopSitesFactory::GetForProfile(profile);
      if (!sites) { Reply(id, false, base::Value("Top Sites unavailable")); return; }
      if (!top_sites_observation_.IsObserving()) {
        top_sites_ = sites;  // TopSites is ref-counted; hold it while observing.
        top_sites_observation_.Observe(sites.get());
      }
      auto* history = HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS);
      if (history && !history_observation_.IsObserving()) history_observation_.Observe(history);
      if (history && !favicon_subscription_) {
        favicon_subscription_ = history->AddFaviconsChangedCallback(base::BindRepeating(
            &NewTabHandler::TopSiteFaviconChanged, weak_factory_.GetWeakPtr()));
      }
      QueryRankedSites(id, 0);
      return;
    }
    if (method == "openSettings" && args.size() == 1 && args[0].is_string() &&
        (args[0].GetString() == "sync" || args[0].GetString() == "sync-pair")) {
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      Owner* owner = nullptr;
      for (auto* candidate : Owner::Live()) if (candidate->browser.get() == browser) owner = candidate;
      if (!owner || browser->GetTabStripModel()->GetActiveWebContents() != contents) {
        Reply(id, false, base::Value("Start page is not active")); return;
      }
      owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
          base::UTF8ToUTF16("window.BlancPrototypeHost.api.openPage('settings','" + args[0].GetString() + "')"), base::NullCallback());
      Reply(id, true, base::Value(true)); return;
    }
    if (method == "openIsland" && args.size() == 1 && args[0].is_string() &&
        !args[0].GetString().empty() && args[0].GetString().size() <= 8) {
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      const bool opened = browser &&
          browser->GetTabStripModel()->GetActiveWebContents() == contents &&
          OpenIsland(browser, true, args[0].GetString());
      Reply(id, opened, base::Value(opened ? "" : "Start page is not active"));
      return;
    }
    // The Ledger's Favorites heading opens the utility sheet, as shipping's
    // blanc://bookmarks/ link does, when this Start Page is the active tab.
    if (method == "openSheet" && args.size() == 1 && args[0].is_string()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      // The Favorites link opens Favorites in this tab, as shipping's
      // blanc://bookmarks/ link does (#1614). A private Start Page never
      // gets here (it is refused this method above).
      if (args[0].GetString() == "bookmarks" && browser &&
          browser->GetTabStripModel()->GetActiveWebContents() == contents) {
        contents->GetController().LoadURL(GURL(kFavoritesPageUrl), content::Referrer(),
                                          ui::PAGE_TRANSITION_LINK, std::string());
        Reply(id, true, base::Value(""));
        return;
      }
      const bool opened = browser &&
          browser->GetTabStripModel()->GetActiveWebContents() == contents &&
          OpenUtilitySheet(browser, args[0].GetString());
      Reply(id, opened, base::Value(opened ? "" : "Start page is not active"));
      return;
    }
    if (method == "openMahjong" && args.size() == 1 && args[0].is_bool()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      if (!browser || browser->GetTabStripModel()->GetActiveWebContents() != contents) {
        Reply(id, false, base::Value("Start page is not active"));
        return;
      }
      // A private Start Page keeps its OTR profile in this same window (D1).
      auto* source_profile = Profile::FromWebUI(web_ui());
      const GURL url(source_profile->IsOffTheRecord()
          ? "chrome://blanc-prototype/pages/mahjong.html?private=1"
          : "chrome://blanc-prototype/pages/mahjong.html");
      NavigateParams params(source_profile, url, ui::PAGE_TRANSITION_LINK);
      params.browser = browser;
      params.disposition = args[0].GetBool() ? WindowOpenDisposition::kNewBackgroundTab
                                            : WindowOpenDisposition::kNewForegroundTab;
      Navigate(&params);
      const bool opened = params.navigated_or_inserted_contents != nullptr;
      Reply(id, opened, base::Value(opened));
      return;
    }
    if (method == "openPaint" && args.size() == 1 && args[0].is_bool()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
      if (!browser || browser->GetTabStripModel()->GetActiveWebContents() != contents) {
        Reply(id, false, base::Value("Start page is not active"));
        return;
      }
      auto* source_profile = Profile::FromWebUI(web_ui());
      const GURL url(source_profile->IsOffTheRecord()
          ? "chrome://blanc-prototype/pages/paint.html?private=1"
          : "chrome://blanc-prototype/pages/paint.html");
      NavigateParams params(source_profile, url, ui::PAGE_TRANSITION_LINK);
      params.browser = browser;
      params.disposition = args[0].GetBool() ? WindowOpenDisposition::kNewBackgroundTab
                                            : WindowOpenDisposition::kNewForegroundTab;
      Navigate(&params);
      const bool opened = params.navigated_or_inserted_contents != nullptr;
      Reply(id, opened, base::Value(opened));
      return;
    }
    Reply(id, false, base::Value("Unsupported start-page request"));
  }
  using PinIcon = std::pair<std::string, std::string>;
  void LoadPinFavicons(const std::string& id, Profile* profile,
                       const base::ListValue& pins, int retry = 0);
  void PinFaviconsReady(std::string id, int retry, uint64_t generation,
                        std::vector<PinIcon> icons);
  void PinHistoryBatchReady(std::vector<std::string> keys,
                            base::RepeatingCallback<void(PinIcon)> done,
                            history::QueryResults results);
  void PinHistoryIconNext(std::string key, base::RepeatingCallback<void(PinIcon)> done,
                          std::vector<GURL> candidates, size_t index);
  void PinHistoryIconReady(std::string key, base::RepeatingCallback<void(PinIcon)> done,
                           std::vector<GURL> candidates, size_t index,
                           const favicon_base::FaviconImageResult& result);
  void InvalidatePinIcons() {
    pin_icon_cache_.clear();
    pin_icon_floor_ = ++pin_icon_generation_;
  }
  base::CancelableTaskTracker pin_favicon_tracker_;
  // Per-key generations prevent an older overlapping DB response from
  // replacing a newer icon. Empty results are cached to bound retries.
  std::map<std::string, std::pair<uint64_t, std::string>> pin_icon_cache_;
  uint64_t pin_icon_generation_ = 0;
  uint64_t pin_icon_floor_ = 0;
  void PinsChanged() { InvalidatePinIcons(); Notify("pins"); }
  void ChecklistChanged() { Notify("checklist"); }
  PrefChangeRegistrar checklist_observer_;
  bool checklist_observing_ = false;
  PrefChangeRegistrar pins_pref_observer_;
  bool pins_observing_ = false;
  void LayoutChanged() { Notify("layout"); }
  PrefChangeRegistrar layout_pref_observer_;
  bool layout_observing_ = false;
  void WidgetsChanged() { Notify("widgets"); }
  PrefChangeRegistrar widgets_pref_observer_;
  bool widgets_observing_ = false;
  PrefChangeRegistrar patron_observer_;
  bool patron_observing_ = false;
  PrefChangeRegistrar blancmail_promo_observer_;
  bool blancmail_promo_observing_ = false;
  void ClockChanged() { Notify("clock"); }
  PrefChangeRegistrar clock_pref_observer_;
  bool clock_observing_ = false;
  // Enrich ranked sites only from the local favicon database. Never fetch a
  // remote image, and never query regular history from an off-the-record page.
  void TopSitesReady(std::string id, int retry, uint64_t generation,
                     history::MostVisitedURLList sites) {
    auto* profile = Profile::FromWebUI(web_ui());
    if (!profile || profile->IsOffTheRecord()) return;
    if (generation != top_sites_generation_) {
      RetryTopSites(std::move(id), retry);
      return;
    }
    // Query native History rankings beyond the ten-entry TopSites cache.
    // De-duplicate hosts before pagination, as Billboard renders sites.
    const auto [offset, limit] = top_sites_pages_.at(id);
    std::set<std::string> seen;
    base::ListValue items;
    int rank = 0;
    for (const auto& site : sites) {
      if (!site.url.SchemeIsHTTPOrHTTPS() || site.url.has_username() || site.url.has_password()) continue;
      std::string key(site.url.host());
      if (base::StartsWith(key, "www.")) key.erase(0, 4);
      if (!seen.insert(key).second) continue;
      if (rank++ < offset) continue;
      items.Append(base::DictValue().Set("url", site.url.spec())
          .Set("key", key).Set("title", base::UTF16ToUTF8(site.title)));
      if (items.size() >= static_cast<size_t>(limit)) break;
    }
    auto* history = HistoryServiceFactory::GetForProfile(
        profile, ServiceAccessType::EXPLICIT_ACCESS);
    if (!history) { Reply(id, false, base::Value("History unavailable")); return; }
    // A batch lookup distinguishes a null history database from ordinary
    // missing rows (including Chromium's unvisited prepopulated shortcut).
    // Individual SQL read errors still appear as missing rows in this API.
    std::vector<GURL> urls;
    for (const auto& item : items)
      urls.emplace_back(*item.GetDict().FindString("url"));
    const auto task = history->QueryUrlIds(urls,
        base::BindOnce(&NewTabHandler::TopSitesIdsReady,
                       weak_factory_.GetWeakPtr(), id, retry, generation,
                       items.Clone()), &top_sites_history_tracker_);
    if (task == base::CancelableTaskTracker::kBadTaskId)
      Reply(id, false, base::Value("History unavailable"));
  }
  void TopSitesIdsReady(std::string id, int retry, uint64_t generation,
                        base::ListValue items,
                        std::optional<std::vector<history::URLID>> ids) {
    auto* profile = Profile::FromWebUI(web_ui());
    if (!profile || profile->IsOffTheRecord()) return;
    if (generation != top_sites_generation_) { RetryTopSites(std::move(id), retry); return; }
    if (!ids || ids->size() != items.size()) {
      Reply(id, false, base::Value("History unavailable")); return;
    }
    base::ListValue present;
    for (size_t i = 0; i < items.size(); ++i)
      if ((*ids)[i] != 0) present.Append(items[i].Clone());
    if (present.empty()) { Reply(id, true, base::Value(std::move(present))); return; }
    auto* history = HistoryServiceFactory::GetForProfile(
        profile, ServiceAccessType::EXPLICIT_ACCESS);
    if (!history) { Reply(id, false, base::Value("History unavailable")); return; }
    // QueryUrlIds returns existence, not visit count or title: fetch current
    // rows and reject rows that survive only because they are bookmarked.
    using Visit = std::pair<std::string, std::optional<std::optional<std::string>>>;
    auto done = base::BarrierCallback<Visit>(present.size(), base::BindOnce(
        &NewTabHandler::TopSitesValidated, weak_factory_.GetWeakPtr(), id,
        retry, generation, present.Clone()));
    for (const auto& item : present) {
      const std::string url = *item.GetDict().FindString("url");
      const auto task = history->QueryURL(GURL(url),
          base::BindOnce([](std::string key, base::RepeatingCallback<void(Visit)> callback,
                            history::QueryURLResult result) {
            // A row disappearing or read failure after the first lookup is
            // ambiguous; do not return an incomplete successful ranking.
            std::optional<std::optional<std::string>> title;
            if (result.success) {
              title.emplace(std::nullopt);
              if (result.row.visit_count() > 0)
                title->emplace(base::UTF16ToUTF8(result.row.title()));
            }
            callback.Run({std::move(key), std::move(title)});
          }, url, done), &top_sites_history_tracker_);
      if (task == base::CancelableTaskTracker::kBadTaskId) done.Run({url, std::nullopt});
    }
  }
  void TopSitesValidated(std::string id, int retry, uint64_t generation,
                         base::ListValue items,
                         std::vector<std::pair<std::string, std::optional<std::optional<std::string>>>> visits) {
    auto* profile = Profile::FromWebUI(web_ui());
    if (!profile || profile->IsOffTheRecord()) return;
    if (generation != top_sites_generation_) { RetryTopSites(std::move(id), retry); return; }
    std::map<std::string, std::optional<std::optional<std::string>>> by_url;
    for (auto& [url, title] : visits) by_url.insert_or_assign(url, std::move(title));
    base::ListValue valid;
    for (auto& item : items) {
      auto& site = item.GetDict();
      auto found = by_url.find(*site.FindString("url"));
      if (found == by_url.end() || !found->second) {
        Reply(id, false, base::Value("History unavailable or site no longer present"));
        return;
      }
      if (!*found->second) continue;
      site.Set("title", **found->second);
      valid.Append(std::move(item));
    }
    auto* favicon = FaviconServiceFactory::GetForProfile(
        profile, ServiceAccessType::EXPLICIT_ACCESS);
    if (!favicon || valid.empty()) { Reply(id, true, base::Value(std::move(valid))); return; }
    auto done = base::BarrierCallback<PinIcon>(valid.size(), base::BindOnce(
        &NewTabHandler::TopSiteIconsReady, weak_factory_.GetWeakPtr(), id,
        retry, generation, valid.Clone()));
    for (const auto& item : valid) {
      const std::string url = *item.GetDict().FindString("url");
      const auto task = favicon->GetFaviconImageForPageURL(GURL(url),
          base::BindOnce([](std::string key, base::RepeatingCallback<void(PinIcon)> callback,
                            const favicon_base::FaviconImageResult& result) {
            callback.Run({std::move(key), FaviconDataUrl(result.image)});
          }, url, done), &top_sites_icon_tracker_);
      if (task == base::CancelableTaskTracker::kBadTaskId) done.Run({url, {}});
    }
  }
  void QueryRankedSites(std::string id, int retry) {
    auto* profile = Profile::FromWebUI(web_ui());
    auto* history = profile && !profile->IsOffTheRecord()
        ? HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS) : nullptr;
    if (!history) { Reply(id, false, base::Value("History unavailable")); return; }
    // Bound the local query like the History sheet; only one page's rows and
    // local icons are validated. No remote icon or history request is made.
    const auto task = history->QueryMostVisitedURLs(5000,
        base::BindOnce(&NewTabHandler::TopSitesReady, weak_factory_.GetWeakPtr(),
            id, retry, top_sites_generation_), &top_sites_history_tracker_);
    if (task == base::CancelableTaskTracker::kBadTaskId)
      Reply(id, false, base::Value("History unavailable"));
  }
  void RetryTopSites(std::string id, int retry) {
    if (retry) { Reply(id, false, base::Value("Top Sites changed; retry")); return; }
    QueryRankedSites(std::move(id), 1);
  }
  std::map<std::string, std::pair<int, int>> top_sites_pages_;
  void TopSiteFaviconChanged(const std::set<GURL>&, const GURL&) {
    ++top_sites_generation_;
    InvalidatePinIcons();
    Notify("topSites");
    Notify("pins");
  }
  void TopSiteIconsReady(std::string id, int retry, uint64_t generation,
                         base::ListValue items, std::vector<PinIcon> icons) {
    auto* profile = Profile::FromWebUI(web_ui());
    if (!profile || profile->IsOffTheRecord()) return;
    if (generation != top_sites_generation_) { RetryTopSites(std::move(id), retry); return; }
    std::map<std::string, std::string> by_url;
    for (auto& [url, icon] : icons) if (!icon.empty()) by_url.insert_or_assign(url, std::move(icon));
    for (auto& item : items) {
      auto& site = item.GetDict();
      const auto found = by_url.find(*site.FindString("url"));
      if (found != by_url.end()) site.Set("favicon", found->second);
    }
    Reply(id, true, base::Value(std::move(items)));
  }
  base::CancelableTaskTracker top_sites_icon_tracker_;
  base::CancelableTaskTracker top_sites_history_tracker_;
  base::CallbackListSubscription favicon_subscription_;
  uint64_t top_sites_generation_ = 0;
  base::ScopedObservation<bookmarks::BookmarkModel, bookmarks::BookmarkModelObserver>
      bookmark_observation_{this};
  base::ScopedObservation<history::HistoryService, history::HistoryServiceObserver>
      history_observation_{this};
  scoped_refptr<history::TopSites> top_sites_;
  base::ScopedObservation<history::TopSites, history::TopSitesObserver>
      top_sites_observation_{this};
  base::ScopedObservation<blanc::DesktopSyncService, blanc::DesktopSyncService::Observer>
      sync_observation_{this};
  base::WeakPtrFactory<NewTabHandler> weak_factory_{this};
};

void NewTabHandler::LoadPinFavicons(const std::string& id, Profile* profile,
                       const base::ListValue& pins, int retry) {
    const uint64_t generation = ++pin_icon_generation_;
    auto* history_service = HistoryServiceFactory::GetForProfile(
        profile, ServiceAccessType::EXPLICIT_ACCESS);
    if (history_service && !history_observation_.IsObserving())
      history_observation_.Observe(history_service);
    auto* model = LoadedBookmarkModel(profile);
    if (model && !bookmark_observation_.IsObserving()) bookmark_observation_.Observe(model);
    auto done = base::BarrierCallback<PinIcon>(pins.size(), base::BindOnce(
        &NewTabHandler::PinFaviconsReady, weak_factory_.GetWeakPtr(), id,
        retry, generation));
    std::vector<std::string> history_keys;
    for (const auto& item : pins) {
      const std::string url = *item.GetDict().FindString("url");
      std::string favorite_icon;
      if (model) {
        auto nodes = model->GetNodesByURL(GURL(url));
        // Shipping uses the first matching Favorite in insertion order.
        if (!nodes.empty()) {
          const auto first = std::min_element(nodes.begin(), nodes.end(),
              [](const auto& a, const auto& b) {
                if (a->date_added() != b->date_added())
                  return a->date_added() < b->date_added();
                return a->id() < b->id();
              });
          favorite_icon = FaviconDataUrl(model->GetFavicon(*first));
        }
      }
      if (!favorite_icon.empty() || !history_service) {
        done.Run({url, favorite_icon});
      } else {
        history_keys.push_back(url);
      }
    }
    if (!history_keys.empty()) {
      // Query the history once for all pins. Only retained local visits may
      // supply a fallback; this never fetches a remote icon.
      history::QueryOptions options;
      options.max_count = 5000;
      options.duplicate_policy = history::QueryOptions::REMOVE_ALL_DUPLICATES;
      const auto task = history_service->QueryHistory(std::u16string(), options,
          base::BindOnce(&NewTabHandler::PinHistoryBatchReady,
                         weak_factory_.GetWeakPtr(), history_keys, done),
          &pin_favicon_tracker_);
      if (task == base::CancelableTaskTracker::kBadTaskId)
        for (const auto& key : history_keys) done.Run({key, {}});
    }
  }

// Shipping's history icon is keyed by hostname with leading www removed;
// scheme and port do not distinguish sites. Query only retained visits and
// try their local favicon mappings newest first, with a bounded lookup budget.
void NewTabHandler::PinHistoryBatchReady(std::vector<std::string> keys,
    base::RepeatingCallback<void(PinIcon)> done, history::QueryResults results) {
  auto site_key = [](const GURL& url) {
    std::string host(url.host());
    if (base::StartsWith(host, "www.")) host.erase(0, 4);
    return host;
  };
  for (auto& key : keys) {
    const std::string wanted = site_key(GURL(key));
    std::vector<GURL> candidates;
    for (const auto& result : results) {
      if (result.url().SchemeIsHTTPOrHTTPS() && site_key(result.url()) == wanted) {
        candidates.push_back(result.url());
        if (candidates.size() == 256) break;
      }
    }
    PinHistoryIconNext(std::move(key), done, std::move(candidates), 0);
  }
}

void NewTabHandler::PinHistoryIconNext(std::string key,
    base::RepeatingCallback<void(PinIcon)> done, std::vector<GURL> candidates,
    size_t index) {
  auto* profile = Profile::FromWebUI(web_ui());
  auto* service = profile && !profile->IsOffTheRecord()
      ? FaviconServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS)
      : nullptr;
  if (!service || index >= candidates.size()) {
    done.Run({std::move(key), {}});
    return;
  }
  const GURL candidate = candidates[index];
  const auto task = service->GetFaviconImageForPageURL(candidate,
      base::BindOnce(&NewTabHandler::PinHistoryIconReady,
                     weak_factory_.GetWeakPtr(), key, done, candidates, index),
      &pin_favicon_tracker_);
  // A rejected task post cannot safely be treated as an empty bitmap followed
  // by synchronous recursive posts; settle this key immediately.
  if (task == base::CancelableTaskTracker::kBadTaskId) done.Run({std::move(key), {}});
}

void NewTabHandler::PinHistoryIconReady(std::string key,
    base::RepeatingCallback<void(PinIcon)> done, std::vector<GURL> candidates,
    size_t index, const favicon_base::FaviconImageResult& result) {
  std::string icon = FaviconDataUrl(result.image);
  if (!icon.empty()) {
    done.Run({std::move(key), std::move(icon)});
    return;
  }
  PinHistoryIconNext(std::move(key), std::move(done), std::move(candidates), index + 1);
}

void NewTabHandler::PinFaviconsReady(std::string id, int retry, uint64_t generation,
                                    std::vector<PinIcon> icons) {
    auto* profile = Profile::FromWebUI(web_ui());
    if (!profile || profile->IsOffTheRecord()) return;
    auto* prefs = profile->GetPrefs();
    if (!prefs || !prefs->FindPreference(kStartPagePinsPref)) return;
    // Re-read current pins to avoid resurrecting a pin removed while the
    // local database lookup was outstanding.
    auto pins = SanitizeStartPins(prefs->GetList(kStartPagePinsPref));
    if (generation >= pin_icon_floor_) {
      for (auto& [key, icon] : icons) {
        auto found = pin_icon_cache_.find(key);
        if (found == pin_icon_cache_.end() || generation >= found->second.first)
          pin_icon_cache_.insert_or_assign(key, std::make_pair(generation, std::move(icon)));
      }
    }
    // If the list or an icon changed while looking up, fetch the current set
    // once more. Respond even if it changes again, so callers never hang.
    bool missing = false;
    std::set<std::string> current;
    for (const auto& item : pins) {
      const auto& url = *item.GetDict().FindString("url");
      current.insert(url);
      if (!pin_icon_cache_.contains(url)) missing = true;
    }
    std::erase_if(pin_icon_cache_, [&](const auto& item) { return !current.contains(item.first); });
    if (missing && retry == 0 && !pins.empty()) {
      LoadPinFavicons(id, profile, pins, retry + 1);
      return;
    }
    for (auto& item : pins) {
      auto& pin = item.GetDict();
      const auto found = pin_icon_cache_.find(*pin.FindString("url"));
      if (found != pin_icon_cache_.end() && !found->second.second.empty())
        pin.Set("favicon", found->second.second);
    }
    Reply(id, true, base::Value(base::DictValue().Set("max", static_cast<int>(kStartPageMaxPins))
        .Set("pins", std::move(pins))));
  }

// Public Store HTML is treated only as data. Never load it into the Island DOM.
// Deliberately conservative: changed markup produces an explicit unavailable state.
base::ListValue ParseStoreResults(const std::string& html) {
  base::ListValue items;
  std::set<std::string> seen;
  const std::string marker = "data-item-id=\"";
  size_t at = 0;
  while ((at = html.find(marker, at)) != std::string::npos && items.size() < 6) {
    at += marker.size();
    const auto end = html.find('"', at);
    if (end == std::string::npos) break;
    const std::string id = html.substr(at, end - at);
    const auto next = html.find(marker, end);
    const auto card = html.substr(end, std::min(size_t(20000), next - end));
    if (id.size() != 32 || id.find_first_not_of("abcdefghijklmnop") != std::string::npos || !seen.insert(id).second) continue;
    auto text = [&](const std::string& start, const std::string& close) {
      auto begin = card.find(start);
      if (begin == std::string::npos) return std::string();
      begin = card.find('>', begin);
      if (begin == std::string::npos) return std::string();
      const auto stop = card.find(close, ++begin);
      if (stop == std::string::npos || stop - begin > 1000) return std::string();
      const auto raw = card.substr(begin, stop - begin);
      if (raw.find('<') != std::string::npos) return std::string();
      return base::UTF16ToUTF8(base::UnescapeForHTML(base::UTF8ToUTF16(raw)));
    };
    const auto name = text("<h2", "</h2>");
    if (name.empty() || card.find("/" + id + "\"") == std::string::npos) continue;
    base::DictValue item;
    item.Set("id", id);
    item.Set("name", name);
    item.Set("description", text("<p class=\"g3IrHd\"", "</p>"));
    // The card's first image can be a promotional screenshot. The public
    // serialized item record instead identifies the extension's actual icon.
    const std::string icon_marker = "[\"" + id + "\",\"";
    auto icon_at = html.find(icon_marker);
    if (icon_at != std::string::npos) {
      icon_at += icon_marker.size();
      const auto icon_end = html.find('"', icon_at);
      if (icon_end != std::string::npos && icon_end - icon_at < 2048) {
        const GURL icon(html.substr(icon_at, icon_end - icon_at));
        if (icon.is_valid() && icon.SchemeIs("https") &&
            icon.host() == "lh3.googleusercontent.com" && !icon.has_username() &&
            !icon.has_password() && !icon.has_port() && !icon.has_query() &&
            !icon.has_ref() && icon.path().find('=') == std::string::npos) {
          item.Set("icon", icon.spec() + "=s72");
        }
      }
    }

    items.Append(std::move(item));
  }
  return items;
}

// Keep the native extension commands and policy checks, but report the menu outcome
// separately from focus changes so the Island can stay visible behind the menu.
bool ValidIslandExtensionId(std::string_view id) {
  return id.size() == 32 && std::ranges::all_of(id, [](char c) {
    return c >= 'a' && c <= 'p';
  });
}

bool IsExtensionSettingsRoute(std::string_view url) {
  constexpr std::string_view prefix = "chrome://extensions/?id=";
  return url.starts_with(prefix) && ValidIslandExtensionId(url.substr(prefix.size()));
}

using IslandAccess = extensions::PermissionsManager::UserSiteAccess;
constexpr std::pair<const char*, IslandAccess> kIslandAccessChoices[] = {
    {"click", IslandAccess::kOnClick}, {"site", IslandAccess::kOnSite},
    {"all", IslandAccess::kOnAllSites}};

// extensions/browser/permissions_manager.h. Build the choices again at commit
// time. UpdateSiteAccess CHECKs that the choice is still available.
base::Value IslandSiteAccess(Profile* profile, const extensions::Extension& extension,
                             content::WebContents* tab, const char*& refusal) {
  using Manager = extensions::PermissionsManager;
  auto* manager = Manager::Get(profile);
  if (extension.is_theme() || !manager->HasRequestedHostPermissions(extension)) {
    refusal = "This extension doesn’t ask for site access.";
    return base::Value();
  }
  if (!manager->CanAffectExtension(extension)) {
    refusal = "Chromium doesn’t allow site access changes for this extension.";
    return base::Value();
  }
  refusal = "This extension is unavailable on the current page.";
  if (!tab) return base::Value();
  const auto& url = tab->GetLastCommittedURL();
  const auto& origin = tab->GetPrimaryMainFrame()->GetLastCommittedOrigin();
  if (origin.opaque() || !origin.IsSameOriginWith(url::Origin::Create(url)) ||
      extension.permissions_data()->IsRestrictedUrl(url, nullptr))
    return base::Value();
  if (manager->GetUserSiteSetting(origin) != Manager::UserSiteSetting::kCustomizeByExtension) {
    refusal = "The site setting applies to all extensions.";
    return base::Value();
  }
  const auto current = manager->GetUserSiteAccess(extension, url);
  base::ListValue options;
  std::string value;
  for (const auto& [name, access] : kIslandAccessChoices) {
    if (current == access) value = name;
    if (manager->CanUserSelectSiteAccess(extension, url, access)) options.Append(name);
  }
  if (options.empty()) return base::Value();
  refusal = nullptr;
  return base::Value(base::DictValue().Set("current", value).Set("options", std::move(options))
      .Set("site", origin.GetURL().GetHost()).Set("origin", origin.Serialize()));
}

bool ChangeIslandSiteAccess(Profile* profile, const extensions::Extension& extension,
                            content::WebContents* tab, const base::Value& site,
                            const std::string& choice, const std::string& expected) {
  if (!site.is_dict() || expected != *site.GetDict().FindString("origin") ||
      !site.GetDict().FindList("options")->contains(choice)) return false;
  for (const auto& [name, access] : kIslandAccessChoices) {
    if (choice != name) continue;
    // extensions/browser/permissions/site_permissions_helper.h
    extensions::SitePermissionsHelper(profile).UpdateSiteAccess(
        extension, tab, access, tab->GetPrimaryMainFrame()->GetLastCommittedOrigin());
    return true;
  }
  return false;
}

struct IslandExtensionState {
  bool on;
  bool private_allowed;
  std::string reason;
  base::Value site;
  base::DictValue capabilities;

  // extensions/browser/management_policy.h. A force install, a disabled
  // extension and a restricted page need not forbid the same operations.
  IslandExtensionState(Profile* profile, const extensions::Extension& extension,
                       content::WebContents* tab)
      : on(extensions::ExtensionRegistry::Get(profile)->enabled_extensions().Contains(extension.id())),
        private_allowed(extensions::util::IsIncognitoEnabled(extension.id(), profile)),
        reason(IslandExtensionReason(profile, extension)) {
    const char* site_refusal = nullptr;
    site = IslandSiteAccess(profile, extension, tab, site_refusal);
    auto* policy = extensions::ExtensionSystem::Get(profile)->management_policy();
    const bool editable = policy->UserMayModifySettings(&extension, nullptr);
    const bool forced_off = policy->MustRemainDisabled(&extension, nullptr);
    const bool locked_theme = extension.is_theme() &&
        ThemeServiceFactory::GetForProfile(profile)->UsingPolicyTheme();
    const bool toggle = editable && !locked_theme &&
        (on ? !policy->MustRemainEnabled(&extension, nullptr) : !forced_off);
    const bool private_editable = editable && !policy->MustRemainIsolatedModeEnabled(&extension);
    auto capability = [this](const std::string& key, const char* refusal) {
      capabilities.Set(key, !refusal);
      if (refusal) capabilities.Set(key + "Reason", refusal);
    };
    constexpr const char* managed = "Your organization manages this setting.";
    const char* toggle_refusal = nullptr;
    if (reason == "developer") toggle_refusal = "Developer mode is off.";
    else if (reason == "corrupted") toggle_refusal = "Repair this extension in Chrome first.";
    else if (reason == "unsupported") toggle_refusal = "This extension is incompatible with Chromium.";
    else if (reason == "blocklisted") toggle_refusal = "Chromium blocked this extension.";
    else if (!toggle || reason == "policy" ||
             (reason == "crashed" && !policy->UserMayLoad(&extension)))
      toggle_refusal = managed;
    else if (!reason.empty() && reason != "permissions" && reason != "crashed")
      toggle_refusal = "This setting is unavailable.";
    capability("canToggle", toggle_refusal);
    capability("canRemove", editable && !policy->MustRemainInstalled(&extension, nullptr)
        ? nullptr : managed);
    capability("canAllowPrivate", !private_editable ? managed :
        extension.is_theme() || !extensions::util::CanBeIncognitoEnabled(&extension)
            ? "This extension can’t run in private windows." : nullptr);
    capability("canChangeSiteAccess", !editable ? managed :
        !on ? "Turn the extension on first." : site_refusal);
  }
};

base::ListValue IslandPermissionWarnings(const extensions::Extension& extension) {
  // extensions/common/permissions/permissions_data.h
  base::ListValue warnings;
  for (const auto& warning : extension.permissions_data()->GetPermissionMessages()) {
    warnings.Append(base::UTF16ToUTF8(warning.message()));
    for (const auto& detail : warning.submessages())
      warnings.Append(base::UTF16ToUTF8(detail));
  }
  return warnings;
}

using IslandIconReply = base::OnceCallback<void(base::DictValue)>;

// extensions/common/api/extension_action/action_info.h. Disabled extensions
// have no live toolbar action, but can still declare just action.default_icon.
extensions::ExtensionResource IslandExtensionIconResource(
    const extensions::Extension& extension, int size) {
  auto resource = extensions::IconsInfo::GetIconResource(
      &extension, size, ExtensionIconSet::Match::kBigger);
  if (resource.empty()) resource = extensions::IconsInfo::GetIconResource(
      &extension, size, ExtensionIconSet::Match::kSmaller);
  if (!resource.empty()) return resource;
  const auto* action = extensions::ActionInfo::GetExtensionActionInfo(&extension);
  if (action) {
    for (auto match : {ExtensionIconSet::Match::kBigger, ExtensionIconSet::Match::kSmaller}) {
      const auto& path = action->default_icon.Get(size, match);
      if (!path.empty()) return extension.GetResource(path);
    }
  }
  return resource;
}

// extensions/browser/image_loader.h and extensions/common/manifest_handlers/icons_handler.h.
// Load manifest resources through Chromium, never through a renderer URL.
void LoadIslandExtensionIcon(Profile* profile, const extensions::Extension& extension,
                             int size, base::DictValue item, IslandIconReply reply) {
  auto resource = IslandExtensionIconResource(extension, size);
  if (resource.empty()) {
    // extensions/browser/icon_util.h supplies Chromium's icon for manifests
    // with no artwork, including after the toolbar action has gone away.
    item.Set(size == 32 ? "icon" : "icon128",
             extensions::GetPlaceholderIconUrl(size, extension.name()).spec());
    std::move(reply).Run(std::move(item));
    return;
  }
  auto* loader = extensions::ImageLoader::Get(profile);
  auto loaded = base::BindOnce([](int side, base::DictValue row, IslandIconReply done,
                                  const gfx::Image& image) {
    std::string data;
    if (!image.IsEmpty()) {
      const auto bitmap = image.AsImageSkia().GetRepresentation(1.0f).GetBitmap();
      if (!bitmap.drawsNothing()) data = webui::GetBitmapDataUrl(
          skia::ImageOperations::Resize(bitmap, skia::ImageOperations::RESIZE_BEST, side, side));
    }
    row.Set(side == 32 ? "icon" : "icon128", std::move(data));
    std::move(done).Run(std::move(row));
  }, size, std::move(item), std::move(reply));
  if (!loader) {
    std::move(loaded).Run(gfx::Image());
    return;
  }
  loader->LoadImageAsync(&extension, resource, gfx::Size(size, size), std::move(loaded));
}

class IslandExtensionMenu : public extensions::ExtensionContextMenuModel {
 public:
  IslandExtensionMenu(const extensions::Extension* extension,
                      BrowserWindowInterface* browser, bool pinned,
                      base::RepeatingClosure closed)
      : ExtensionContextMenuModel(extension, browser, pinned, nullptr, true,
                                  ContextMenuSource::kToolbarAction),
        closed_(std::move(closed)) {}
  void ExecuteCommand(int command, int flags) override {
    selected = true;
    ExtensionContextMenuModel::ExecuteCommand(command, flags);
  }
  void MenuClosed(ui::SimpleMenuModel* source) override {
    ExtensionContextMenuModel::MenuClosed(source);
    if (source == this) closed_.Run();
  }
  bool selected = false;
 private:
  base::RepeatingClosure closed_;
};

// The interface language for this launch, read once so a change in Settings
// applies after a relaunch, as in shipping (ui_language.h).
const std::optional<std::string>& LaunchUiLanguage() {
  static const base::NoDestructor<std::optional<std::string>> pin(blanc::ui_language::Pin(
      g_browser_process->local_state()->GetString(std::string(blanc::ui_language::kPref))));
  return *pin;
}

// Device-local link routing (F60). All writes pass the same native validator;
// neither sync records nor website messages can install rules.
constexpr char kLinkRoutesPref[] = "blanc.links.routes";
constexpr char kLinkRoutesInAppPref[] = "blanc.links.in_app";
// #1505: New Tab switches to an unused Start Page (shipping's reuseNewTab).
// A profile pref like blanc.tabs.archive, registered in browser_prefs.cc.
constexpr char kReuseNewTabPref[] = "blanc.tabs.reuse_new_tab";
// F59: Settings → Switch tabs with Ctrl+Tab, "recent" (shipping's default) or "list".
constexpr char kTabSwitchOrderPref[] = "blanc.tabs.switch_order";
std::string RouteProfileId(Profile* profile) {
  const auto name = profile->GetOriginalProfile()->GetPath().BaseName().AsUTF8Unsafe();
  return name == "Default" ? "default" : name;
}
ProfileAttributesEntry* RouteProfile(const std::string& id) {
  auto* manager = g_browser_process->profile_manager();
  if (!manager) return nullptr;
  for (auto* entry : manager->GetProfileAttributesStorage().GetAllProfilesAttributes()) {
    const auto dir = entry->GetPath().BaseName().AsUTF8Unsafe();
    if ((id == "default" ? dir == "Default" : dir == id) && !entry->IsOmitted() && !entry->IsSigninRequired()) return entry;
  }
  return nullptr;
}
std::string RouteHost(const GURL& url) {
  if (!url.SchemeIsHTTPOrHTTPS() || !url.has_host()) return "";
  std::string host(url.host());
  if (host.ends_with('.')) host.pop_back();
  return host;
}
std::string NormalizeRouteDomain(std::string value) {
  base::TrimWhitespaceASCII(value, base::TRIM_ALL, &value);
  if (value.empty() || value.size() > 200) return "";
  const bool full = value.find("://") != std::string::npos;
  if (!full && value.find_first_of(" \t\r\n/\\:@?#*%[]") != std::string::npos) return "";
  const GURL parsed(full ? value : "http://" + value + "/");
  auto host = RouteHost(parsed);
  if (host.empty() || host.starts_with('.') || host.find("..") != std::string::npos) return "";
  if (!parsed.HostIsIPAddress() && host.starts_with("www.") && host.substr(4).find('.') != std::string::npos) host.erase(0, 4);
  return host.size() <= 200 ? host : "";
}
std::optional<base::ListValue> ValidateLinkRoutes(const base::ListValue& input) {
  if (input.size() > 50) return std::nullopt;
  base::ListValue output;
  std::set<std::string> seen;
  for (const auto& raw : input) {
    if (!raw.is_dict()) return std::nullopt;
    const auto& row = raw.GetDict();
    const auto* id = row.FindString("id");
    const auto* match = row.FindDict("match");
    const auto* destination = row.FindDict("destination");
    const auto* kind = match ? match->FindString("kind") : nullptr;
    const auto* text = match ? match->FindString("value") : nullptr;
    const auto* profile = destination ? destination->FindString("profileId") : nullptr;
    if (!id || id->empty() || id->size() > 64 || !std::ranges::all_of(*id, [](char c) {
          return base::IsAsciiAlphaNumeric(c) || c == '_' || c == '-';
        }) || !seen.insert(*id).second || !kind || !text || !profile || !RouteProfile(*profile)) return std::nullopt;
    std::string value;
    if (*kind == "domain") value = NormalizeRouteDomain(*text);
    else if (*kind == "contains") {
      base::TrimWhitespaceASCII(*text, base::TRIM_ALL, &value);
      if (std::ranges::any_of(value, [](unsigned char c) {return c < 32 || c == 127;})) return std::nullopt;
    } else return std::nullopt;
    if (value.empty() || value.size() > 200) return std::nullopt;
    const auto* space = destination->Find("spaceId");
    if (space && !space->is_none() && (!space->is_string() || !base::Uuid::ParseLowercase(space->GetString()).is_valid())) return std::nullopt;
    const auto* private_value = destination->Find("private");
    if (private_value && !private_value->is_bool()) return std::nullopt;
    output.Append(base::DictValue().Set("id", *id)
        .Set("match", base::DictValue().Set("kind", *kind).Set("value", value))
        .Set("destination", base::DictValue().Set("profileId", *profile)
            .Set("spaceId", space ? space->Clone() : base::Value())
            .Set("private", destination->FindBool("private").value_or(false))));
  }
  return output;
}
void ObserveLinkRouteProfiles();
base::ListValue ReadLinkRoutes() {
  ObserveLinkRouteProfiles();
  auto* prefs = g_browser_process->local_state();
  base::ListValue output;
  std::set<std::string> ids;
  for (const auto& raw : prefs->GetList(kLinkRoutesPref)) {
    base::ListValue single; single.Append(raw.Clone());
    auto valid = ValidateLinkRoutes(single);
    if (valid && !valid->empty() && ids.insert(*valid->front().GetDict().FindString("id")).second)
      output.Append(std::move(valid->front()));
    if (output.size() == 50) break;
  }
  return output;
}
bool WriteLinkRoutes(const base::ListValue& input) {
  auto valid = ValidateLinkRoutes(input);
  if (!valid) return false;
  auto* prefs = g_browser_process->local_state();
  prefs->SetList(kLinkRoutesPref, std::move(*valid));
  prefs->CommitPendingWrite();
  return true;
}
std::optional<base::DictValue> MatchingLinkRoute(const GURL& url, const std::set<std::string>& skipped = {}) {
  const auto host = RouteHost(url);
  if (host.empty() || url.has_username() || url.has_password() || url.spec().size() > 8192) return std::nullopt;
  for (const auto& value : ReadLinkRoutes()) {
    const auto& row = value.GetDict();
    if (skipped.contains(*row.FindString("id"))) continue;
    const auto& match = *row.FindDict("match");
    const auto& rule = *match.FindString("value");
    bool matches = *match.FindString("kind") == "contains"
        ? base::ToLowerASCII(url.spec()).find(base::ToLowerASCII(rule)) != std::string::npos
        : host == rule || (!url.HostIsIPAddress() && !GURL("http://" + rule).HostIsIPAddress() && host.ends_with("." + rule));
    if (matches) return row.Clone();
  }
  return std::nullopt;
}
std::string RouteProfileName(ProfileAttributesEntry* entry) {
  return base::UTF16ToUTF8(entry->GetLocalProfileName());
}
base::DictValue LinkRouteSettings(Profile* profile) {
  auto* manager = g_browser_process->profile_manager();
  base::ListValue profiles;
  bool any_spaces = false;
  for (auto* entry : manager->GetProfileAttributesStorage().GetAllProfilesAttributesSortedForDisplay()) {
    if (entry->IsOmitted() || entry->IsSigninRequired()) continue;
    const auto dir = entry->GetPath().BaseName().AsUTF8Unsafe();
    base::ListValue spaces;
    if (auto* loaded = manager->GetProfileByPath(entry->GetPath())) {
      const auto& meta = loaded->GetPrefs()->GetDict(kSpacesMetaPref);
      const auto* items = meta.FindDict("items"); const auto* order = meta.FindList("order");
      if (items && order) for (const auto& id : *order) {
        if (!id.is_string()) continue;
        const auto* item = items->FindDict(id.GetString()); const auto* name = item ? item->FindString("name") : nullptr;
        if (name) spaces.Append(base::DictValue().Set("id", id.GetString()).Set("name", *name));
      }
    }
    any_spaces |= !spaces.empty();
    profiles.Append(base::DictValue().Set("id", dir == "Default" ? "default" : dir)
        .Set("name", RouteProfileName(entry)).Set("spaces", std::move(spaces)));
  }
  const bool shown = profiles.size() > 1 || any_spaces;
  return base::DictValue().Set("ready", true).Set("shown", shown).Set("profiles", std::move(profiles))
      .Set("profileId", RouteProfileId(profile)).Set("routes", ReadLinkRoutes())
      .Set("inApp", g_browser_process->local_state()->GetBoolean(kLinkRoutesInAppPref));
}
base::Value SiteLinkRoute(BrowserWindowInterface* browser, content::WebContents* page) {
  if (!page || page->GetBrowserContext()->IsOffTheRecord() || HasInheritedDocumentPolicy(page) ||
      page->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) return base::Value();
  if (g_browser_process->profile_manager()->GetProfileAttributesStorage().GetNumberOfProfiles() < 2) return base::Value();
  const auto host = NormalizeRouteDomain(page->GetLastCommittedURL().spec());
  if (host.empty()) return base::Value();
  const auto profile = RouteProfileId(browser->GetProfile()), space = WindowSpace(browser);
  bool on = false; std::string elsewhere;
  for (const auto& raw : ReadLinkRoutes()) {
    const auto& row = raw.GetDict(); const auto& match = *row.FindDict("match");
    if (*match.FindString("kind") != "domain" || *match.FindString("value") != host) continue;
    const auto& target = *row.FindDict("destination"); const auto* saved_space = target.FindString("spaceId");
    const bool here = *target.FindString("profileId") == profile && (saved_space ? *saved_space : "") == space &&
        !target.FindBool("private").value_or(false);
    on = here;
    if (!here) if (auto* entry = RouteProfile(*target.FindString("profileId"))) elsewhere = RouteProfileName(entry);
    break;
  }
  return base::Value(base::DictValue().Set("scope", space.empty() ? "profile" : "space").Set("on", on).Set("elsewhere", elsewhere));
}
class LinkRouteProfileObserver final : public ProfileAttributesStorage::Observer {
 public:
  LinkRouteProfileObserver() { g_browser_process->profile_manager()->GetProfileAttributesStorage().AddObserver(this); }
  void OnProfileWasRemoved(const base::FilePath&, const std::u16string&) override {
    if (auto* prefs = g_browser_process->local_state()) {
      prefs->SetList(kLinkRoutesPref, ReadLinkRoutes()); prefs->CommitPendingWrite();
    }
  }
};
void ObserveLinkRouteProfiles() {
  static base::NoDestructor<LinkRouteProfileObserver> observer;
}

// The native URL remains here while the destination profile / Space opens.
// The host sees only an unguessable one-use token and a stable Space ID.
bool BeginLinkRoute(const GURL& url, const base::DictValue& rule, BrowserWindowInterface* source, bool background, std::set<std::string> attempted = {});
struct PendingLinkRoute {
  GURL url;
  std::string profile, space;
  std::set<std::string> attempted;
  bool private_tab = false, background = false;
  base::WeakPtr<BrowserWindowInterface> destination, source;
};
std::map<std::string, PendingLinkRoute>& PendingLinkRoutes() {
  static base::NoDestructor<std::map<std::string, PendingLinkRoute>> value;
  return *value;
}
BrowserWindowInterface* RouteWindow(Profile* profile = nullptr, const std::string& space = "") {
  BrowserWindowInterface* found = nullptr;
  GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
    if (!IsIslandWindow(browser) || IsHoldWindow(browser) || IsMiniWindow(browser) || browser->IsDeleteScheduled() ||
        browser->GetProfile()->IsOffTheRecord() || (profile && browser->GetProfile() != profile)) return true;
    if (!space.empty() && WindowSpace(browser) != space) return true;
    found = browser; return false;
  }, BrowserCollection::Order::kActivation);
  return found;
}
#include "blanc/browser/ui/mini_window_controller.inc"
#include "blanc/browser/ui/spaces_across_profiles.inc"

BrowserWindowInterface* EnsureRouteWindow() {
  if (auto* browser = RouteWindow()) return browser;
  // A destination can disappear while its existing profile loads. Preserve
  // the accepted link by making an ordinary window in the last usable profile.
  auto* profile = ProfileManager::GetLastUsedProfileAllowedByPolicy();
  if (!profile || profile->IsOffTheRecord() ||
      GetBrowserWindowCreationStatusForProfile(*profile) != BrowserWindowInterface::CreationStatus::kOk) return nullptr;
  BrowserWindowCreateParams params(profile, true);
  params.should_trigger_session_restore = false;
  return CreateBlancWindow(std::move(params));
}
void OpenRoutedURL(BrowserWindowInterface* browser, const GURL& url, bool private_tab, bool background) {
  if (!browser || browser->IsDeleteScheduled()) return;
  NavigateParams params(browser, url, ui::PAGE_TRANSITION_LINK);
  if (private_tab) params.initiating_profile = browser->GetProfile()->GetPrimaryOTRProfile(true);
  params.disposition = background ? WindowOpenDisposition::kNewBackgroundTab : WindowOpenDisposition::kNewForegroundTab;
  params.window_action = background ? NavigateParams::WindowAction::kShowWindowInactive : NavigateParams::WindowAction::kShowWindow;
  // A fresh browser-side navigation intentionally carries no opener, source
  // origin, sandbox privileges, POST body or renderer-provided URL loader.
  Navigate(&params);
}
void FinishLinkRoute(const std::string& token, bool accepted) {
  auto it = PendingLinkRoutes().find(token);
  if (it == PendingLinkRoutes().end()) return;
  auto pending = std::move(it->second); PendingLinkRoutes().erase(it);
  auto* target = pending.destination.get();
  const bool same_profile = target && RouteProfile(pending.profile) && RouteProfileId(target->GetProfile()) == pending.profile;
  if (same_profile && (!accepted || (!pending.space.empty() && WindowSpace(target) != pending.space))) {
    // A refused Space switch still opens in the rule's profile, in a new
    // ordinary window, matching shipping's resolveRoutedRuntime fallback.
    auto* profile = target->GetProfile();
    if (GetBrowserWindowCreationStatusForProfile(*profile) == BrowserWindowInterface::CreationStatus::kOk) {
      BrowserWindowCreateParams params(profile, true); params.should_trigger_session_restore = false;
      target = CreateBlancWindow(std::move(params), waap::NewWindowCreationSource::kNavigation);
    } else target = nullptr;
  } else if (!same_profile) target = nullptr;
  if (!target) {target = pending.source ? pending.source.get() : EnsureRouteWindow(); pending.private_tab = false;}
  OpenRoutedURL(target, pending.url, pending.private_tab, pending.background);
}
void RetryLinkRoute(const std::string& token) {
  auto it = PendingLinkRoutes().find(token);
  if (it == PendingLinkRoutes().end()) return;
  auto pending = std::move(it->second); PendingLinkRoutes().erase(it);
  auto rule = MatchingLinkRoute(pending.url, pending.attempted);
  if (rule && BeginLinkRoute(pending.url, *rule, pending.source.get(), pending.background, std::move(pending.attempted))) return;
  OpenRoutedURL(pending.source ? pending.source.get() : EnsureRouteWindow(), pending.url, false, pending.background);
}

void OfferLinkRoute(const std::string& token, int attempts) {
  auto it = PendingLinkRoutes().find(token);
  if (it == PendingLinkRoutes().end()) return;
  auto* browser = it->second.destination.get();
  if (!browser || attempts <= 0) {FinishLinkRoute(token, false); return;}
  if (it->second.space.empty() || WindowSpace(browser) == it->second.space) {FinishLinkRoute(token, true); return;}
  Owner* owner = nullptr;
  for (auto* candidate : Owner::Live()) if (candidate->browser.get() == browser) owner = candidate;
  if (owner && owner->view && owner->view->GetWebContents()->GetLastCommittedURL() == GURL("chrome://blanc-prototype/host.html")) {
    owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.routeExternalLink(" + base::UTF8ToUTF16(base::GetQuotedJSONString(token)) + u"," +
      base::UTF8ToUTF16(base::GetQuotedJSONString(it->second.space)) + u")", base::NullCallback());
  }
  base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
      base::BindOnce(&OfferLinkRoute, token, attempts - 1), base::Milliseconds(200));
}
void LoadedRouteProfile(std::string token, Profile* profile) {
  auto it = PendingLinkRoutes().find(token);
  if (it == PendingLinkRoutes().end()) return;
  if (!profile || profile->IsOffTheRecord() || profile->ShutdownStarted() || !RouteProfile(it->second.profile)) {RetryLinkRoute(token); return;}
  auto& pending = it->second;
  if (!pending.space.empty()) {
    const auto* items = profile->GetPrefs()->GetDict(kSpacesMetaPref).FindDict("items");
    if (!items || !items->FindDict(pending.space)) {RetryLinkRoute(token); return;}
  }
  auto* browser = RouteWindow(profile, pending.space);
  if (!browser && pending.space.empty()) browser = RouteWindow(profile);
  if (!browser) {
    if (GetBrowserWindowCreationStatusForProfile(*profile) != BrowserWindowInterface::CreationStatus::kOk) {FinishLinkRoute(token, false); return;}
    BrowserWindowCreateParams params(profile, true);
    params.should_trigger_session_restore = false;
    browser = CreateBlancWindow(std::move(params), waap::NewWindowCreationSource::kNavigation);
    if (!browser) {FinishLinkRoute(token, false); return;}
    chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, false);
    if (pending.background) browser->GetWindow()->ShowInactive(); else browser->GetWindow()->Show();
  }
  pending.destination = browser->GetWeakPtr();
  OfferLinkRoute(token, 50);
}
bool BeginLinkRoute(const GURL& url, const base::DictValue& rule, BrowserWindowInterface* source, bool background, std::set<std::string> attempted) {
  const auto& destination = *rule.FindDict("destination");
  const auto profile_id = *destination.FindString("profileId");
  auto* entry = RouteProfile(profile_id);
  if (!entry || PendingLinkRoutes().size() >= 50) return false;
  const auto* space = destination.FindString("spaceId");
  if (source && RouteProfileId(source->GetProfile()) == profile_id &&
      (!space || WindowSpace(source) == *space) && !destination.FindBool("private").value_or(false)) return false;
  const auto token = base::Uuid::GenerateRandomV4().AsLowercaseString();
  PendingLinkRoute pending;
  pending.url = url; pending.profile = profile_id; pending.space = space ? *space : "";
  pending.attempted = std::move(attempted); pending.attempted.insert(*rule.FindString("id"));
  pending.private_tab = destination.FindBool("private").value_or(false); pending.background = background;
  if (source) pending.source = source->GetWeakPtr();
  PendingLinkRoutes().emplace(token, std::move(pending));
  if (!g_browser_process->profile_manager()->LoadProfile(entry->GetPath().BaseName(), false,
      base::BindOnce(&LoadedRouteProfile, token))) {PendingLinkRoutes().erase(token); return false;}
  return true;
}
class LinkRouteSource final : public base::SupportsUserData::Data {
 public:
  LinkRouteSource(content::WebContents* source, content::RenderFrameHost* frame, const GURL& url)
      : source(source->GetWeakPtr()), document(frame->GetWeakDocumentPtr()), url(url) {}
  base::WeakPtr<content::WebContents> source;
  content::WeakDocumentPtr document;
  GURL url;
};
constexpr char kLinkRouteSource[] = "blanc.link-route.source";
constexpr char kLinkRouteActivation[] = "blanc.link-route.activation";

#include "blanc/browser/ui/tab_handoff.inc"
#include "blanc/browser/ui/trust_receipt.inc"
#include "blanc/browser/ui/protected_media.inc"
#include "blanc/browser/ui/profile_import.inc"
#include "blanc/browser/ui/chromium_settings_handler.inc"
#include "blanc/browser/ui/utility_sheet_ops.inc"
#include "blanc/browser/ui/favorites_page.inc"

// A bounded, sequence-confined navigation outcome reducer. It intentionally
// distinguishes a committed document from every inconclusive outcome.
class BlancNavigationOutcomeState {
 public:
  enum class Result { kCommitted, kSameDocument, kNotCommitted, kUnknown };
  void Start(int64_t id) { Record({id, true, Result::kUnknown}); }
  void Finish(int64_t id, bool committed, bool error, bool same_document) {
    Record({id, false, committed ? (error ? Result::kNotCommitted : (same_document ? Result::kSameDocument : Result::kCommitted))
                                 : Result::kUnknown});
  }
  void Bind(int64_t id) {
    if (result_) return;
    target_ = id;
    for (const auto& event : early_) {
      Apply(event);
      if (result_) break;
    }
    early_.clear();
  }
  void Unknown() { if (!result_) result_ = Result::kUnknown; }
  std::optional<Result> result() const { return result_; }
 private:
  struct Event { int64_t id; bool start; Result result; };
  void Record(Event event) {
    if (result_) return;
    if (!target_) {
      if (early_.size() >= 32) { Unknown(); early_.clear(); }
      else early_.push_back(event);
      return;
    }
    Apply(event);
  }
  void Apply(Event event) {
    if (event.start) {
      if (event.id == *target_) started_ = true;
      else if (started_) Unknown();
      return;
    }
    if (event.id == *target_) result_ = event.result;
  }
  std::optional<int64_t> target_;
  std::optional<Result> result_;
  std::vector<Event> early_;
  bool started_ = false;
};

// Pure guard for one Island search intent against a live tab/document.
bool BlancSearchIntentCurrent(bool active, bool pending_navigation,
                              bool visible_matches_committed,
                              std::string_view actual_navigation_id,
                              std::string_view expected_navigation_id,
                              std::string_view actual_url,
                              std::string_view expected_url) {
  return active && !pending_navigation && visible_matches_committed &&
         actual_navigation_id == expected_navigation_id && actual_url == expected_url;
}

// These are the only virtual URL aliases used by regular and primary-private
// Start Pages. Never accept arbitrary extra query parameters as an alias.
bool BlancSearchVisibleMatches(const GURL& visible, const GURL& committed,
                               bool regular_profile, bool primary_private) {
  if (visible == committed) return true;
  if (visible != GURL("chrome://newtab/")) return false;
  return (regular_profile && committed == GURL("chrome://blanc-prototype/pages/newtab.html")) ||
         (primary_private && committed == GURL("chrome://blanc-prototype/pages/newtab.html?private=1"));
}

class CreatedSearchTabCapture : public TabStripModelObserver {
 public:
  CreatedSearchTabCapture(TabStripModel* model, content::WebContents* original)
      : model_(model), original_(original ? original->GetWeakPtr() : nullptr) {
    model_->AddObserver(this);
  }
  ~CreatedSearchTabCapture() override { if (model_) model_->RemoveObserver(this); }
  void OnTabStripModelChanged(TabStripModel* model, const TabStripModelChange& change,
                              const TabStripSelectionChange& selection) override {
    if (model != model_ || invalid_) return;
    if (change.type() == TabStripModelChange::kInserted) {
      const auto* insert = change.GetInsert();
      if (seen_ || insert->contents.size() != 1 || !original_ ||
          SelectionContents(selection.old_state) != original_.get()) { invalid_ = true; return; }
      auto* candidate = insert->contents[0].contents.get();
      if (!candidate || SelectionContents(selection.new_state) != candidate ||
          model_->GetIndexOfWebContents(candidate) == TabStripModel::kNoTab) {
        invalid_ = true; return;
      }
      seen_ = true; created_ = candidate->GetWeakPtr();
    } else if (selection.active_tab_changed() || change.type() != TabStripModelChange::kSelectionOnly) {
      invalid_ = true;
    }
  }
  void OnTabStripModelDestroyed(TabStripModel*) override { model_ = nullptr; invalid_ = true; }
  base::WeakPtr<content::WebContents> Match(content::WebContents* returned) const {
    if (invalid_ || !seen_ || !model_ || !created_ || created_.get() != returned ||
        model_->GetActiveWebContents() != created_.get() ||
        model_->GetIndexOfWebContents(created_.get()) == TabStripModel::kNoTab) return {};
    return created_;
  }
 private:
  raw_ptr<TabStripModel> model_;
  base::WeakPtr<content::WebContents> original_;
  base::WeakPtr<content::WebContents> created_;
  bool seen_ = false;
  bool invalid_ = false;
};

class Handler : public content::WebUIMessageHandler, public extensions::ExtensionUninstallDialog::Delegate,
                public ExtensionEnableFlowDelegate, public views::WidgetObserver,
#if BUILDFLAG(BLANC_LINUX_PACKAGED)
                public UpgradeObserver, public BuildStateObserver,
#endif
                public base::PowerSuspendObserver, public history::HistoryServiceObserver {
 public:
  ~Handler() override { CancelExtensionDialog(); if (archive_power_observing_) base::PowerMonitor::GetInstance()->RemovePowerSuspendObserver(this); }
  void OnResume() override { ResetArchiveGrace(); auto_grace_ = base::TimeTicks::Now(); }
  void OnHistoryDeletions(history::HistoryService*, const history::DeletionInfo& info) override {
    if (!info.IsAllHistory()) return;
    ResetArchiveGrace();
    auto* prefs = Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs();
    prefs->ClearPref(kArchiveEntriesPref); prefs->CommitPendingWrite();
  }
  void HistoryServiceBeingDeleted(history::HistoryService*) override { archive_history_.Reset(); }
  void RegisterMessages() override {
    base::PowerMonitor::GetInstance()->AddPowerSuspendObserver(this); archive_power_observing_ = true;
    auto* profile = Profile::FromWebUI(web_ui())->GetOriginalProfile();
    if (auto* history = HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS)) archive_history_.Observe(history);
    web_ui()->RegisterMessageCallback(
        "blancPrototype",
        base::BindRepeating(&Handler::Handle, base::Unretained(this)));
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    web_ui()->RegisterMessageCallback(
        "blancTest", base::BindRepeating(&Handler::HandleTest,
                                        base::Unretained(this)));
#endif
    auto_timer_.Start(FROM_HERE, base::Seconds(30),
        base::BindRepeating(&Handler::AutoTick, weak_factory_.GetWeakPtr()));
    // Restored windows can become active before the Island's Owner subscribes
    // to activation. Arm edge sampling for that already-active window too;
    // otherwise a split's inset page never delivers a move at window y=0.
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) AutoHideActivated(owner);
    // The Island hears Island setting changes at once, so turning hover-open
    // off ends a dwell already under way.
    NormalizeAppIcon(Profile::FromWebUI(web_ui()));
    island_prefs_.Init(Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs());
    island_prefs_.Add(kTabArchivePref, base::BindRepeating(&Handler::ResetArchiveGrace, base::Unretained(this)));
    island_prefs_.Add(kIslandHoverOpenPref, base::BindRepeating(&Handler::OnIslandSettingChanged,
                                                                base::Unretained(this)));
    island_prefs_.Add(std::string(blanc::island_autohide::kPref),
                      base::BindRepeating(&Handler::OnIslandAutoHideChanged, base::Unretained(this)));
    island_prefs_.Add(std::string(blanc::island_autohide::kStylePref),
                      base::BindRepeating(&Handler::OnIslandAutoHideStyleChanged, base::Unretained(this)));
    for (const char* pref : {kVerticalTabsTextSizePref, kSearchPriorityResultsPref,
                             kIslandApproachSwellPref, kAppIconPref, kIslandTabIndicatorsPref})
      island_prefs_.Add(pref, base::BindRepeating(&Handler::OnIslandSettingChanged, base::Unretained(this)));
    island_prefs_.Add(kIslandSiteColorsPref,
                      base::BindRepeating(&Handler::OnSiteColorsChanged, base::Unretained(this)));
    island_prefs_.Add(kIslandSizePref,
                      base::BindRepeating(&Handler::OnIslandSizeChanged, base::Unretained(this)));
    island_prefs_.Add(blanc::kVisualThemePref,
                      base::BindRepeating(&Handler::OnSurfaceStyleChanged, base::Unretained(this)));
    // Font size restyles open Blanc pages the same way.
    island_prefs_.Add(kDefaultFontSizePref,
                      base::BindRepeating(&Handler::OnSurfaceStyleChanged, base::Unretained(this)));
  }
  // A new size moves the page at once; an Island at rest stays at rest.
  void OnIslandSizeChanged() {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) {
      const bool resting = owner->height <= owner->strip_height;
      owner->strip_height = IslandStripHeight(Profile::FromWebUI(web_ui()));
      if (resting || owner->height < owner->strip_height) owner->height = owner->strip_height;
      if (owner->view && BrowserViewFor(owner)) BrowserViewFor(owner)->InvalidateLayout();
    }
    OnIslandSettingChanged();
  }
  void OnSiteColorsChanged() {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) owner->SiteColorsChanged();
    OnIslandSettingChanged();
  }
  // Restyle in place so a game or a search survives. The Start Page also
  // repaints its wallpaper when the replacement stylesheet loads.
  void OnSurfaceStyleChanged() {
    // Each window's Island handler restyles its host and its tabs once;
    // every other Blanc page's handler leaves it to them.
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    auto* prefs = Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs();
    const auto visual = base::UTF8ToUTF16(blanc::VisualThemeId(blanc::GetVisualTheme(prefs)));
    auto restyle = [&visual](content::WebContents* contents) {
      if (!contents) return;
      contents->GetPrimaryMainFrame()->ForEachRenderFrameHost([&visual](content::RenderFrameHost* frame) {
        const GURL& url = frame->GetLastCommittedURL();
        if (!frame->IsRenderFrameLive() || !url.SchemeIs(content::kChromeUIScheme) ||
            url.host() != "blanc-prototype" ||
            !content::ChildProcessSecurityPolicy::GetInstance()->HasWebUIBindings(
                frame->GetProcess()->GetID())) return;
        frame->ExecuteJavaScript(
            u"(()=>{const root=document.documentElement;if(!root)return;"
            u"if(root.dataset.visualTheme!=='" + visual + u"')root.dataset.visualTheme='" + visual + u"';"
            u"const links=[...document.querySelectorAll('link[rel=\"stylesheet\"][href^=\"pages.css\"]')];"
            u"if(!links.length)return;const next=links[0].cloneNode();next.href='pages.css?restyle='+Date.now();"
            u"next.addEventListener('load',()=>{for(const link of links)link.remove();window.dispatchEvent(new Event('blanc-surface-changed'));},{once:true});"
            u"links[links.length-1].after(next);})()",
            base::NullCallback());
      });
    };
    restyle(web_ui()->GetWebContents());
    auto* model = owner->browser->GetTabStripModel();
    for (int i = 0; i < model->count(); ++i) restyle(model->GetWebContentsAt(i));
    // The settings sheet's card follows it too.
    OnIslandSettingChanged();
  }
  void OnIslandAutoHideStyleChanged() {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) ApplyAutoHideStyle(owner);
    OnIslandSettingChanged();
  }
  void OnIslandAutoHideChanged() {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) ApplyAutoHide(owner);
    OnIslandSettingChanged();
  }
#if BUILDFLAG(IS_MAC)
  void OnJavascriptAllowed() override {
    auto* contents = web_ui()->GetWebContents();
    if (!base::FeatureList::IsEnabled(kBlancMacLiquidGlass) || !IsIslandHost() ||
        web_ui()->GetRenderFrameHost() != contents->GetPrimaryMainFrame())
      return;
    auto* owner = GetOwner(contents);
    owner->glass_changed =
        base::BindRepeating(&Handler::SendGlassState, weak_factory_.GetWeakPtr());
    CreateIslandGlass(owner);
  }
  void SendGlassState(bool enabled) {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) {
      if (!enabled) SetIslandGlassTone(owner, std::nullopt);
      owner->glass_enabled = enabled;
      if (auto* browser = BrowserViewFor(owner)) browser->InvalidateLayout();
    }
    if (!IsJavascriptAllowed() || !IsIslandHost()) return;
    web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeEvent",
        base::Value("nativeGlass"), base::Value(enabled));
  }
#endif
#if BUILDFLAG(BLANC_LINUX_PACKAGED)
  // Only the main Island document publishes the recommendation to its pills.
  bool IsUpdateHost() {
    return IsIslandHost() && web_ui()->GetRenderFrameHost() ==
        web_ui()->GetWebContents()->GetPrimaryMainFrame();
  }
  void OnJavascriptAllowed() override {
    if (!IsUpdateHost()) return;
    upgrade_observation_.Observe(UpgradeDetector::GetInstance());
    build_observation_.Observe(g_browser_process->GetBuildState());
    OnUpgradeRecommended();
  }
  void OnUpdate(const BuildState*) override {
    // Withdrawing a package can stop the detector's timer without another
    // OnUpgradeRecommended notification.
    OnUpgradeRecommended();
  }
  void OnUpgradeRecommended() override {
    if (!IsJavascriptAllowed() || !IsUpdateHost()) return;
    const std::string current = CurrentRecommendedVersion();
    if (recommended_version_ == current) return;
    recommended_version_ = current;
    web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeEvent",
        base::Value("update-ready"), base::Value(current));
  }
  base::ScopedObservation<UpgradeDetector, UpgradeObserver> upgrade_observation_{this};
  base::ScopedObservation<BuildState, BuildStateObserver> build_observation_{this};
  std::string recommended_version_;
#endif
#if BUILDFLAG(IS_LINUX)
  std::optional<base::DictValue> last_window_buttons_;
  bool last_frame_maximized_ = false;
  void SendWindowButtons() {
    if (!IsJavascriptAllowed() || !IsIslandHost()) return;
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner->view || !owner->view->GetWidget()) return;
    auto* widget = owner->view->GetWidget();
    auto* compositor = widget->GetCompositor();
    const float scale = compositor ? compositor->device_scale_factor() : 1.f;
    const bool maximized = widget->IsMaximized();
    auto data = blanc::LinuxWindowButtons::Measure(*owner->view).ToValue();
    data.Set("deviceScaleFactor", scale);
    if (last_frame_maximized_ == maximized && last_window_buttons_ == data) return;
    last_frame_maximized_ = maximized;
    last_window_buttons_ = data.Clone();
    web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeEvent",
        base::Value("windowButtons"), base::Value(std::move(data)));
  }
#endif
  void OnIslandSettingChanged() {
    NormalizeAppIcon(Profile::FromWebUI(web_ui()));
    if (IsJavascriptAllowed())
      web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeEvent", base::Value("settings"));
  }
  void OnJavascriptDisallowed() override {
    auto_timer_.Stop();
#if BUILDFLAG(BLANC_LINUX_PACKAGED)
    upgrade_observation_.Reset();
    build_observation_.Reset();
    recommended_version_.clear();
#endif
    archive_history_.Reset();
    if (archive_power_observing_) { base::PowerMonitor::GetInstance()->RemovePowerSuspendObserver(this); archive_power_observing_ = false; }
    if (archive_running_) {
      auto* runtime = ArchiveRuntime::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile());
      const auto pending = runtime->pending;
      for (const auto& id : pending) ArchiveRollback(id);
      runtime->busy = false; archive_running_ = false;
    }
    if (quiet_settings_) quiet_settings_->Close();
    // Rail hover previews: a reloaded host draws no cards, so nothing of
    // theirs may outlive it (a click area over the page, a thumbnail watch).
    thumbnail_requests_.clear();
    thumbnail_warms_.clear();
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) {
#if BUILDFLAG(IS_MAC)
      if (owner->glass && web_ui()->GetRenderFrameHost() ==
                              web_ui()->GetWebContents()->GetPrimaryMainFrame()) {
        owner->glass_enabled = false;
        SetIslandGlassTone(owner, std::nullopt);
        owner->glass.reset();
      }
#endif
      owner->hover_card_bounds = gfx::Rect();
      owner->thumbnail_watch.reset();
      owner->thumbnail_watch_tab = -1;
      owner->rail_cards_shown = false;
    }
    // A navigated or torn-down host must not receive a late history reply.
    weak_factory_.InvalidateWeakPtrs();
    tracker_.TryCancelAll();
    split_closes_.clear();
    pending_navigations_.clear();
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    test_quiet_delay_.reset();
    test_calls_.clear();
    largest_test_call_ = 0;
#endif
    StopWatchingExtensionReloadPrompt();
    reload_prompt_.Reset();
    CancelExtensionDialog();
    extension_menu_runner_.reset();
    extension_menu_adapter_.reset();
    extension_menu_.reset();
    store_loader_.reset();
    icon_loaders_.clear();
  }

 private:
  class NavigationWatch : public content::WebContentsObserver {
   public:
    NavigationWatch(content::WebContents* tab, base::RepeatingClosure changed)
        : content::WebContentsObserver(tab), changed_(std::move(changed)) {}
    void DidStartNavigation(content::NavigationHandle* handle) override {
      if (!handle->IsInPrimaryMainFrame()) return;
      state_.Start(handle->GetNavigationId()); Notify();
    }
    void DidFinishNavigation(content::NavigationHandle* handle) override {
      if (!handle->IsInPrimaryMainFrame()) return;
      const bool committed = handle->HasCommitted();
      state_.Finish(handle->GetNavigationId(), committed,
                    committed && handle->IsErrorPage(), handle->IsSameDocument());
      Notify();
    }
    void WebContentsDestroyed() override { state_.Unknown(); Notify(); }
    void PrimaryMainFrameRenderProcessGone(base::TerminationStatus) override {
      state_.Unknown(); Notify();
    }
    void Bind(int64_t id) { state_.Bind(id); Notify(); }
    void Unknown() { state_.Unknown(); Notify(); }
    std::optional<BlancNavigationOutcomeState::Result> result() const {
      return state_.result();
    }
   private:
    void Notify() { if (state_.result()) changed_.Run(); }
    BlancNavigationOutcomeState state_;
    base::RepeatingClosure changed_;
  };
  struct PendingNavigation {
    uint64_t generation;
    std::unique_ptr<NavigationWatch> watch;
    bool created;
    int target_tab_id;
    uint64_t creation_epoch;
  };
  std::map<std::string, PendingNavigation> pending_navigations_;
  uint64_t navigation_generation_ = 0;
  void NavigationChanged(std::string id, uint64_t generation) {
    // Never destroy an observer in its callback or during LoadURLWithParams.
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&Handler::FinishNavigation,
                                 weak_factory_.GetWeakPtr(), id, generation));
  }
  void NavigationTimedOut(std::string id, uint64_t generation) {
    auto it = pending_navigations_.find(id);
    if (it == pending_navigations_.end() || it->second.generation != generation)
      return;
    it->second.watch->Unknown();
  }
  void FinishNavigation(std::string id, uint64_t generation) {
    auto it = pending_navigations_.find(id);
    if (it == pending_navigations_.end() || it->second.generation != generation)
      return;
    auto result = it->second.watch->result();
    if (!result) return;
    const bool created = it->second.created;
    const int tab_id = it->second.target_tab_id;
    const uint64_t epoch = it->second.creation_epoch;
    pending_navigations_.erase(it);
    using Result = BlancNavigationOutcomeState::Result;
    if (created) {
      base::DictValue value;
      value.Set("status", *result == Result::kCommitted ? "committed" : *result == Result::kSameDocument ? "same-document" : *result == Result::kNotCommitted ? "failed" : "unknown");
      value.Set("tabId", tab_id); value.Set("selectionEpoch", base::NumberToString(epoch));
      Reply(id, true, base::Value(std::move(value)));
    } else if (*result == Result::kCommitted) Reply(id, true, base::Value(true));
    else if (*result == Result::kSameDocument) {
      base::DictValue outcome;
      outcome.Set("status", "same-document");
      Reply(id, true, base::Value(std::move(outcome)));
    } else if (*result == Result::kNotCommitted)
      Reply(id, false, base::Value("The page could not be opened."));
    else Reply(id, false, base::Value("The action may still complete. Check the page before retrying."));
  }
  void StartObservedNavigation(const std::string& id, content::WebContents* tab,
                               const GURL& url, ui::PageTransition transition, bool created = false, uint64_t epoch = 0) {
    if (pending_navigations_.size() >= 16 || pending_navigations_.contains(id)) {
      Reply(id, false, base::Value("Too many pending actions."));
      return;
    }
    const uint64_t generation = ++navigation_generation_;
    auto watch = std::make_unique<NavigationWatch>(tab,
        base::BindRepeating(&Handler::NavigationChanged,
                            weak_factory_.GetWeakPtr(), id, generation));
    pending_navigations_.emplace(id, PendingNavigation{generation, std::move(watch), created, sessions::SessionTabHelper::IdForTab(tab).id(), epoch});
    base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
        FROM_HERE, base::BindOnce(&Handler::NavigationTimedOut,
                                 weak_factory_.GetWeakPtr(), id, generation),
        base::Seconds(8));
    content::NavigationController::LoadURLParams params(url);
    params.transition_type = transition;
    auto weak_self = weak_factory_.GetWeakPtr();
    auto result = tab->GetController().LoadURLWithParamsForResult(params);
    if (!weak_self) return;
    auto it = pending_navigations_.find(id);
    if (it == pending_navigations_.end() || it->second.generation != generation)
      return;
    if (result.has_value() && result.value())
      it->second.watch->Bind(result.value()->GetNavigationId());
    else
      it->second.watch->Unknown();
  }

  // SitePermissionsHelper can show Chromium's reload prompt after loading
  // icons. The permission change has already completed by then. Track the
  // actual prompt separately from the bridge reply, including its Mac sheet.
  base::CallbackListSubscription reload_prompt_shown_;
  base::OneShotTimer reload_prompt_timeout_;
  base::ScopedObservation<views::Widget, views::WidgetObserver> reload_prompt_{this};
  void StopWatchingExtensionReloadPrompt() {
    reload_prompt_timeout_.Stop();
    reload_prompt_shown_ = {};
  }
  void WatchExtensionReloadPrompt() {
    StopWatchingExtensionReloadPrompt();
    // chrome/browser/ui/extensions/reload_page_dialog_controller.h supplies
    // the Reload button ID regardless of locale or how the dialog is hosted.
    reload_prompt_shown_ =
        ui::ElementTracker::GetElementTracker()->AddElementShownInAnyContextCallback(
            extensions::kReloadPageDialogOkButtonElementId,
            base::BindRepeating(&Handler::ExtensionReloadPromptShown, weak_factory_.GetWeakPtr()));
  }
  void ExtensionReloadPromptShown(ui::TrackedElement* element) {
    if (!element || !IsJavascriptAllowed() || reload_prompt_.IsObserving()) return;
    auto* owner = GetOwner(web_ui()->GetWebContents());
    auto* view = owner && owner->view ? BrowserViewFor(owner) : nullptr;
    auto* button = element->AsA<views::TrackedElementViews>();
    auto* widget = button ? button->view()->GetWidget() : nullptr;
    if (!widget || !view) return;
    // ui/views/widget/widget.h. A permission change can also prompt other
    // windows on this origin. Only guard the Island that owns this widget.
    for (auto* parent = widget->parent(); parent; parent = parent->parent()) {
      if (parent != view->GetWidget() && parent != owner->view->GetWidget()) continue;
      StopWatchingExtensionReloadPrompt();
      reload_prompt_.Observe(widget);
      web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeEvent",
          base::Value("extensionReloadPrompt"), base::Value(true));
      break;
    }
  }
  void OnWidgetDestroying(views::Widget* widget) override {
    reload_prompt_.Reset();
    if (IsJavascriptAllowed())
      web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeEvent",
          base::Value("extensionReloadPrompt"), base::Value(false));
  }

  // Both delegates may answer inline. Take the callback exactly once and
  // unwind the delegate's stack before releasing the dialog or flow.
  base::OnceCallback<void(bool)> extension_result_;
  std::unique_ptr<extensions::ExtensionUninstallDialog> extension_uninstall_;
  std::unique_ptr<ExtensionEnableFlow> extension_enable_;

  void CancelExtensionDialog() {
    extension_result_.Reset();
    extension_enable_.reset();
    extension_uninstall_.reset();
  }
  bool ExtensionDialogPending() const {
    return extension_enable_ || extension_uninstall_ || reload_prompt_.IsObserving() ||
        (extension_menu_runner_ && extension_menu_runner_->IsRunning());
  }
  void ExtensionDialogFinished(bool done) {
    if (extension_result_)
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
          FROM_HERE, base::BindOnce(std::move(extension_result_), done));
  }
  void OnExtensionUninstallDialogClosed(bool started, const std::u16string&) override {
    ExtensionDialogFinished(started);
  }
  void ExtensionEnableFlowFinished() override { ExtensionDialogFinished(true); }
  void ExtensionEnableFlowAborted(bool) override { ExtensionDialogFinished(false); }
  void ReplyExtensionDialog(std::string request_id, bool done) {
    CancelExtensionDialog();
    Reply(request_id, true, base::Value(base::DictValue().Set("done", done)));
  }
  void StartExtensionDialog(const std::string& request_id, Profile* profile,
                            gfx::NativeWindow parent, const extensions::Extension& extension,
                            bool remove) {
    extension_result_ = base::BindOnce(&Handler::ReplyExtensionDialog,
        weak_factory_.GetWeakPtr(), request_id);
    if (remove) {
      extension_uninstall_ = extensions::ExtensionUninstallDialog::Create(profile, parent, this);
      extension_uninstall_->ConfirmUninstall(&extension, extensions::UNINSTALL_REASON_USER_INITIATED,
          extensions::UNINSTALL_SOURCE_TOOLBAR_CONTEXT_MENU);
    } else {
      // chrome/browser/ui/extensions/extension_enable_flow.h
      extension_enable_ = std::make_unique<ExtensionEnableFlow>(profile, extension.id(), this);
      extension_enable_->StartForNativeWindow(parent);
    }
  }

  void ExtensionListReady(std::string id, int tab_id, std::string navigation,
                          std::vector<base::DictValue> rows) {
    base::ListValue items;
    for (auto& row : rows) items.Append(std::move(row));
    Reply(id, true, base::Value(base::DictValue().Set("items", std::move(items))
        .Set("tabId", tab_id).Set("navigation", navigation)));
  }

  void ListIslandExtensions(const std::string& id, BrowserWindowInterface* browser,
                             Profile* profile, content::WebContents* tab) {
    auto* container = BrowserView::GetBrowserViewForBrowser(browser)
                          ->toolbar()->extensions_container_for_testing();
    auto* actions = container ? container->GetToolbarViewModel() : nullptr;
    const auto installed = extensions::ExtensionRegistry::Get(profile)->GenerateInstalledExtensionsSet();
    const auto active_theme = ThemeServiceFactory::GetForProfile(profile)->GetThemeID();
    const auto count = std::ranges::count_if(installed, [](const auto& extension) {
      return IslandExtensionVisible(*extension);
    });
    // The navigation entry timestamp changes even for a reload of the same URL.
    auto* entry = tab ? tab->GetController().GetLastCommittedEntry() : nullptr;
    const std::string navigation = entry ? base::NumberToString(entry->GetUniqueID()) + "/" +
        base::NumberToString(entry->GetTimestamp().ToDeltaSinceWindowsEpoch().InMicroseconds()) : "";
    auto ready = base::BarrierCallback<base::DictValue>(count,
        base::BindOnce(&Handler::ExtensionListReady, weak_factory_.GetWeakPtr(), id,
            tab ? sessions::SessionTabHelper::IdForTab(tab).id() : -1, navigation));
    for (const auto& extension : installed) {
      if (!IslandExtensionVisible(*extension)) continue;
      const auto& key = extension->id();
      const auto location = extension->location();
      IslandExtensionState state(profile, *extension, tab);
      // These settings can change in another window without changing any
      // visible row text. Reuse the access decision already made for this tab.
      std::string fingerprint = state.private_allowed ? "1" : "0";
      if (state.site.is_dict()) fingerprint += *state.site.GetDict().FindString("current");
      auto* action = actions && tab && state.on && !extension->is_theme() &&
          std::ranges::contains(actions->GetAllActionIds(), key)
          ? actions->GetActionModelForId(key) : nullptr;
      auto row = base::DictValue()
          .Set("id", key).Set("name", extension->name()).Set("on", state.on)
          .Set("detailFingerprint", std::move(fingerprint))
          .Set("status", !state.reason.empty() ? "attention" : state.on ? "on" : "off")
          .Set("reason", NullableString(state.reason)).Set("theme", extension->is_theme())
          .Set("active", extension->is_theme() && key == active_theme)
          .Set("runnable", action && action->IsEnabled(tab))
          .Set("warnPrivateReload", state.on && extensions::Manifest::IsUnpackedLocation(location) &&
              !profile->GetPrefs()->GetBoolean(prefs::kExtensionsUIDeveloperMode))
          .Set("source", extensions::Manifest::IsPolicyLocation(location) ? "policy" :
              extensions::Manifest::IsUnpackedLocation(location) ? "unpacked" :
              extension->from_webstore() ? "store" : "other")
          .Set("capabilities", std::move(state.capabilities));
      if (action) {
        const auto icon = action->GetIcon(tab, gfx::Size(32, 32));
        if (icon.IsImage() && !icon.GetImage().IsEmpty()) {
          row.Set("icon", FaviconDataUrl(icon.GetImage()));
          ready.Run(std::move(row));
          continue;
        }
      }
      LoadIslandExtensionIcon(profile, *extension, 32, std::move(row), ready);
    }
  }

  void IslandExtensionDetail(const std::string& id, Profile* profile,
                             const extensions::Extension& extension, IslandExtensionState state) {
    auto detail = base::DictValue()
        .Set("version", extension.GetVersionForDisplay())
        .Set("description", extensions::DescriptionInfo::GetDescription(extension))
        .Set("warnings", IslandPermissionWarnings(extension)).Set("siteAccess", std::move(state.site))
        .Set("privateAllowed", state.private_allowed)
        .Set("capabilities", std::move(state.capabilities));
    if (extension.from_webstore())
      detail.Set("storeUrl", "https://chromewebstore.google.com/detail/" + extension.id());
    LoadIslandExtensionIcon(profile, extension, 128, std::move(detail),
        base::BindOnce([](base::WeakPtr<Handler> self, std::string request_id, base::DictValue result) {
          if (self) self->Reply(request_id, true, base::Value(std::move(result)));
        }, weak_factory_.GetWeakPtr(), id));
  }

  void ExtensionMenuClosed(std::string id) {
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&Handler::ExtensionMenuResult,
                                 weak_factory_.GetWeakPtr(), std::move(id)));
  }
  void ExtensionMenuResult(std::string id) {
    Reply(id, true, base::Value(extension_menu_ && extension_menu_->selected));
  }
  bool IsIslandHost() {
    auto* contents = web_ui()->GetWebContents();
    return GetOwner(contents) && contents->GetLastCommittedURL() ==
        GURL("chrome://blanc-prototype/host.html");
  }
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  // View::Paint includes unlayered children. The compositor normally adds
  // the other layers (including DotIndicator and sometimes the icon).
  // Replay those at their button-relative origins without reading the screen.
  static void PaintButtonLayers(views::View* view, const ui::PaintContext& context,
                                gfx::Vector2d origin, bool root) {
    if (!view->GetVisible() || view->size().IsEmpty()) return;
    if (root || view->layer()) {
      ui::TransformRecorder recorder(context);
      gfx::Transform transform;
      // An unlayered button translates itself relative to its parent.
      transform.Translate(view->layer() ? origin : -view->GetMirroredPosition().OffsetFromOrigin());
      recorder.Transform(transform);
      view->Paint(views::PaintInfo::CreateRootPaintInfo(context, view->size()));
    }
    for (views::View* child : view->GetChildrenInZOrder()) {
      PaintButtonLayers(child, context, origin + child->GetMirroredPosition().OffsetFromOrigin(),
                        /*root=*/false);
    }
  }

  static base::Value ExtensionsButtonState(ExtensionsToolbarButton* button) {
    if (!button->IsDrawn() || button->size().IsEmpty() || !button->GetColorProvider())
      return base::Value();
    SkBitmap bitmap;
    {
      const SkColor surface = button->GetColorProvider()->GetColor(ui::kColorSysSurface);
      ui::CanvasPainter painter(&bitmap, button->size(), 1.0f, surface,
                                /*is_pixel_canvas=*/false);
      // This paint starts at the button, outside the widget's damage pass.
      ui::PaintContext context(painter.context(), ui::PaintContext::CLONE_WITHOUT_INVALIDATION);
      PaintButtonLayers(button, context, gfx::Vector2d(), /*root=*/true);
    }  // CanvasPainter rasterizes on destruction.
    if (bitmap.drawsNothing()) return base::Value();
    return base::Value(base::DictValue()
        .Set("attention", button->HasBlancAttention())
        .Set("accessibleName", base::UTF16ToUTF8(button->GetViewAccessibility().GetCachedName()))
        .Set("accessibleDescription",
             base::UTF16ToUTF8(button->GetViewAccessibility().GetCachedDescription()))
        .Set("tooltip", base::UTF16ToUTF8(button->GetTooltipText()))
        .Set("image", webui::GetBitmapDataUrl(bitmap)));
  }

  class FocusObservation final : public content::WebContentsObserver {
   public:
    explicit FocusObservation(content::WebContents* contents)
        : content::WebContentsObserver(contents) {}
    void OnWebContentsFocused(content::RenderWidgetHost*) override { ++focused; }
    void OnWebContentsLostFocus(content::RenderWidgetHost*) override { ++blurred; }
    int focused = 0;
    int blurred = 0;
  };
  std::unique_ptr<FocusObservation> observed_tab_focus_;
  std::unique_ptr<FocusObservation> observed_chrome_focus_;
  struct TestCall {
    std::string request;
    bool complete = false;
    bool success = false;
    base::Value result;
  };
  std::map<std::string, TestCall> test_calls_;
  uint64_t largest_test_call_ = 0;
  void HandleTest(const base::ListValue& message) {
    if (!IsIslandHost() || message.size() != 3 || !message[0].is_string() ||
        !message[1].is_string() || !message[2].is_list()) return;
    const auto& external_id = message[0].GetString();
    uint64_t number = 0;
    if (external_id.size() > 20 ||
        !base::StringToUint64(external_id, &number) || number == 0) return;
    AllowJavascript();
    const auto reject = [&](const std::string& error) {
      web_ui()->CallJavascriptFunctionUnsafe("blancTestReply", base::Value(external_id),
          base::Value(false), base::Value(error));
    };
    if (!blanc::BlancTestLaunch()) {
      reject("Preview test hooks require --blanc-test."); return;
    }
    std::string request;
    if (!base::JSONWriter::Write(message, &request) || request.size() > 65536) {
      reject("Test request exceeds bounds."); return;
    }
    const std::string id = "blanc-test-" + external_id;
    auto previous = test_calls_.find(id);
    if (previous != test_calls_.end()) {
      if (previous->second.request != request) {
        reject("Test request id was reused with different arguments."); return;
      }
      if (previous->second.complete) {
        web_ui()->CallJavascriptFunctionUnsafe("blancTestReply", base::Value(external_id),
            base::Value(previous->second.success), previous->second.result);
      }
      return;
    }
    if (number <= largest_test_call_) {
      reject("Test request id has retired."); return;
    }
    if (test_calls_.size() >= 512) {
      auto finished = std::ranges::find_if(test_calls_,
          [](const auto& item) { return item.second.complete; });
      if (finished == test_calls_.end()) {
        reject("Too many pending test requests."); return;
      }
      test_calls_.erase(finished);
    }
    largest_test_call_ = number;
    TestCall call;
    call.request = std::move(request);
    test_calls_.emplace(id, std::move(call));
    if (message[1].GetString() == "capabilities") {
      base::DictValue result;
      result.Set("testHooks", true);
      result.Set("profilePrivate", GetOwner(web_ui()->GetWebContents())
          ->browser->GetProfile()->IsOffTheRecord());
      result.Set("contract", "native-production-dispatch-v1");
      Reply(id, true, base::Value(std::move(result)));
      return;
    }
    // Exercise a native BookmarkModel title edit, like Chromium's bookmark
    // editor. It never writes the runner's cache or reconciliation metadata.
    if (message[1].GetString() == "desktopSyncRenameFavorite") {
      const auto& args = message[2].GetList();
      const GURL endpoint(base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII("blanc-sync-endpoint"));
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile();
      auto* model = LoadedBookmarkModel(profile);
      if (!endpoint.SchemeIs("http") || endpoint.host() != "127.0.0.1" ||
          !model || !CanEditFavorites(profile) || args.size() != 2 ||
          !args[0].is_string() || !args[1].is_string()) {
        Reply(id, false, base::Value("Favorite edit refused.")); return;
      }
      const auto nodes = model->GetNodesByURL(GURL(args[0].GetString()));
      if (nodes.size() != 1 || model->client()->IsNodeManaged(nodes.front().get())) {
        Reply(id, false, base::Value("Favorite is not uniquely editable.")); return;
      }
      model->SetTitle(nodes.front().get(), base::UTF8ToUTF16(args[1].GetString()),
                      bookmarks::metrics::BookmarkEditSource::kUser);
      Reply(id, true, base::Value(true)); return;
    }
    // Read the native export even while Sync is off: the runner's last
    // downloaded cache is not the current profile's settings. Use precisely
    // the exporter reconciliation uses, including its device-local exclusions.
    if (message[1].GetString() == "desktopSyncApplySettings") {
      const auto& args = message[2].GetList();
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile();
      const GURL endpoint(base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII("blanc-sync-endpoint"));
      if (!endpoint.SchemeIs("http") || endpoint.host() != "127.0.0.1" ||
          !blanc::DesktopSyncService::ForProfile(profile) || args.size() != 1 || !args[0].is_dict()) {
        reject("Sync settings unavailable"); return;
      }
      for (auto [key, value] : args[0].GetDict()) {
        if (!blanc::SupportedDesktopSyncSetting(key, value)) { reject("Invalid setting"); return; }
      }
      blanc::ApplyDesktopSyncSettings(profile, args[0].GetDict());
      Reply(id, true, base::Value(blanc::ReadDesktopSyncSettings(profile))); return;
    }
    if (message[1].GetString() == "desktopSyncSettings") {
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile();
      if (!message[2].GetList().empty() ||
          !blanc::DesktopSyncService::ForProfile(profile)) {
        Reply(id, false, base::Value("Sync settings unavailable.")); return;
      }
      Reply(id, true, base::Value(blanc::ReadDesktopSyncSettings(profile)));
      return;
    }
    // Preview-only observation/control of the real service. Mutating test
    // operations require an explicit loopback Worker; no production test RPC.
    if (message[1].GetString() == "desktopSyncCall") {
      const auto& args = message[2].GetList();
      if (args.empty() || args.size() > 2 || !args[0].is_string() ||
          (args.size() == 2 && !args[1].is_list())) {
        Reply(id, false, base::Value("Invalid Sync arguments.")); return;
      }
      const std::string method = args[0].GetString();
      const GURL endpoint(base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII("blanc-sync-endpoint"));
      const bool read = method == "settings.exportForSync";
      const bool local = endpoint.SchemeIs("http") && endpoint.host() == "127.0.0.1";
      if (!read && (!local || (method != "sync.status" && method != "sync.beginPairing" &&
          method != "sync.resetRequestWindowForTest" && method != "sync.cadenceForTest" && method != "sync.syncNow" &&
          method != "bookmarks.exportForSync" && method != "sync.listSentToThisDevice" &&
          method != "sync.enable" && method != "sync.disable" &&
          method != "desktop.spaces.apply" && method != "desktop.spaces.snapshotForTest"))) {
        Reply(id, false, base::Value("Sync test method refused.")); return;
      }
      auto* service = blanc::DesktopSyncService::ForProfile(
          GetOwner(web_ui()->GetWebContents())->browser->GetProfile());
      if (!service) { Reply(id, false, base::Value("Sync unavailable.")); return; }
      service->Call(method, args.size() == 2 ? base::WriteJson(args[1].GetList()).value_or("[]") : "[]", base::BindOnce(
          [](base::WeakPtr<Handler> self, std::string id, bool ok, const std::string& json) {
            if (!self) return;
            auto value = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC) : std::nullopt;
            self->Reply(id, value.has_value(), value ? std::move(*value) : base::Value(json));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (message[1].GetString() == "beginTabFocusObservation") {
      const auto& args = message[2].GetList();
      if (args.size() != 1 || !args[0].is_int()) { reject("Invalid focus observation"); return; }
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      content::WebContents* tab = nullptr;
      for (int i = 0; i < model->count(); ++i)
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == args[0].GetInt()) tab = model->GetWebContentsAt(i);
      if (!tab) { reject("Unknown observed tab"); return; }
      observed_tab_focus_ = std::make_unique<FocusObservation>(tab);
      observed_chrome_focus_ = std::make_unique<FocusObservation>(web_ui()->GetWebContents());
      Reply(id, true, base::Value(true)); return;
    }
    if (message[1].GetString() == "tabFocusObservation" && message[2].GetList().empty()) {
      if (!observed_tab_focus_ || !observed_chrome_focus_) { reject("Focus observation not started"); return; }
      Reply(id, true, base::Value(base::DictValue()
          .Set("tabFocusCount", observed_tab_focus_->focused)
          .Set("tabBlurCount", observed_tab_focus_->blurred)
          .Set("chromeFocusCount", observed_chrome_focus_->focused))); return;
    }
    if (message[1].GetString() == "desktopSyncReceiveLayout") {
      const auto& args = message[2].GetList();
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* profile = owner->browser->GetProfile();
      const GURL endpoint(base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII("blanc-sync-endpoint"));
      if (!endpoint.SchemeIs("http") || endpoint.host() != "127.0.0.1" ||
          !blanc::DesktopSyncService::ForProfile(profile) || args.size() != 1 ||
          !args[0].is_string() || (args[0].GetString() != "island" && args[0].GetString() != "vertical")) {
        reject("Invalid remote layout fixture"); return;
      }
      // Exercise the production receiver's exclusion, not an adapter no-op.
      blanc::ApplyDesktopSyncSettings(profile, base::DictValue().Set("tabLayout", args[0].Clone()));
      Reply(id, true, base::Value(owner->vertical ? "vertical" : "island")); return;
    }
    if (message[1].GetString() == "setIslandZoomFactor") {
      const auto& args = message[2].GetList();
      if (args.size() != 1 || (!args[0].is_double() && !args[0].is_int()) || !std::isfinite(args[0].GetDouble()) ||
          args[0].GetDouble() < 0.5 || args[0].GetDouble() > 3) { reject("Invalid Island zoom"); return; }
      auto* host = web_ui()->GetWebContents();
      content::HostZoomMap::GetForWebContents(host)->SetTemporaryZoomLevel(
          host->GetPrimaryMainFrame()->GetGlobalId(), blink::ZoomFactorToZoomLevel(args[0].GetDouble()));
      Reply(id, true, base::Value(true)); return;
    }
    // Browser layout zoom, not CDP visual/pinch scale. Match shipping's
    // internal-page-only test hooks; this dispatch is build/runtime gated.
    if (message[1].GetString() == "activeTabZoomFactor" ||
        message[1].GetString() == "setActiveTabZoomFactor") {
      const auto& args = message[2].GetList();
      const bool set = message[1].GetString() == "setActiveTabZoomFactor";
      if ((!set && !args.empty()) ||
          (set && (args.size() != 1 || (!args[0].is_double() && !args[0].is_int())))) {
        Reply(id, false, base::Value("Invalid zoom arguments.")); return;
      }
      auto* tab = GetOwner(web_ui()->GetWebContents())->browser
          ->GetTabStripModel()->GetActiveWebContents();
      const GURL url = tab ? tab->GetLastCommittedURL() : GURL();
      const bool allowed = url.SchemeIs("chrome") &&
          ((url.host() == "blanc-prototype" &&
            (url.path() == "/pages/newtab.html" || url.path() == "/pages/mahjong.html" ||
             url.path() == "/pages/paint.html")) ||
           url.host() == "newtab" || url.host() == "new-tab-page");
      if (!allowed) { Reply(id, true, base::Value()); return; }
      if (set) {
        const double factor = args[0].GetDouble();
        if (!std::isfinite(factor)) {
          Reply(id, false, base::Value("Invalid zoom factor.")); return;
        }
        // This tab alone, and not kept: a host's level would also zoom the
        // Island, which is served from the same host, and outlive the test.
        content::HostZoomMap::GetForWebContents(tab)->SetTemporaryZoomLevel(
            tab->GetPrimaryMainFrame()->GetGlobalId(),
            blink::ZoomFactorToZoomLevel(std::clamp(factor, 0.5, 3.0)));
      }
      Reply(id, true, base::Value(blink::ZoomLevelToZoomFactor(
          content::HostZoomMap::GetZoomLevel(tab))));
      return;
    }
    const auto& quiet_args = message[2].GetList();
    const auto& quiet_method = message[1].GetString();
    // Test-only operations run behind both the build flag and --blanc-test.
    // F39-10: close the window profile's open connections, as shipping's step
    // closes its session's, so a pop-up's load checks the certificate itself.
    if (quiet_method == "closeAllConnections" && quiet_args.empty()) {
      auto* partition = Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetDefaultStoragePartition();
      partition->GetNetworkContext()->CloseAllConnections(base::BindOnce(
          [](base::WeakPtr<Handler> self, std::string id) { if (self) self->Reply(id, true, base::Value(true)); },
          weak_factory_.GetWeakPtr(), id));
      return;
    }
    // F62 page zoom, read and set as shipping's test hook does: the profile's
    // default (percent), its saved sites, the hosts in its Preferences, and
    // one tab's zoom, zoom mode and drawn width. "crash" ends a tab's renderer.
    if (quiet_method == "pageZoomTest" && !quiet_args.empty() && quiet_args[0].is_string()) {
      const std::string& op = quiet_args[0].GetString();
      auto* profile = Profile::FromWebUI(web_ui())->GetOriginalProfile();
      auto* zoom_map = content::HostZoomMap::GetDefaultForBrowserContext(profile);
      const auto percent = [](double level) {
        return static_cast<int>(std::lround(100 * blink::ZoomLevelToZoomFactor(level)));
      };
      if (op == "default") {
        if (quiet_args.size() == 2 && quiet_args[1].is_int())
          profile->GetZoomLevelPrefs()->SetDefaultZoomLevelPref(
              blink::ZoomFactorToZoomLevel(quiet_args[1].GetInt() / 100.0));
        Reply(id, true, base::Value(percent(profile->GetZoomLevelPrefs()->GetDefaultZoomLevelPref()))); return;
      }
      if (op == "sites" || op == "clear") {
        base::DictValue sites;
        for (const auto& change : zoom_map->GetAllZoomLevels()) {
          if (change.mode != content::HostZoomMap::ZOOM_CHANGED_FOR_HOST) continue;
          if (op == "clear") zoom_map->SetZoomLevelForHost(change.host, zoom_map->GetDefaultZoomLevel());
          else sites.Set(change.host, percent(change.zoom_level));
        }
        Reply(id, true, base::Value(std::move(sites))); return;
      }
      if (op == "prefsHosts") {
        base::ListValue hosts;
        for (const auto [partition, levels] : profile->GetPrefs()->GetDict(prefs::kPartitionPerHostZoomLevels))
          if (levels.is_dict()) for (const auto [host, level] : levels.GetDict()) hosts.Append(host);
        Reply(id, true, base::Value(std::move(hosts))); return;
      }
      if ((op == "tab" || op == "crash") && quiet_args.size() == 2 && quiet_args[1].is_int()) {
        content::WebContents* found = nullptr;
        GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
          auto* tabs = browser->GetTabStripModel();
          for (int i = 0; i < tabs->count() && !found; ++i)
            if (sessions::SessionTabHelper::IdForTab(tabs->GetWebContentsAt(i)).id() == quiet_args[1].GetInt())
              found = tabs->GetWebContentsAt(i);
          return !found;
        });
        if (!found) { Reply(id, true, base::Value()); return; }
        if (op == "crash") {
          auto* process = found->GetPrimaryMainFrame()->GetProcess();
          Reply(id, true, base::Value(process && process->IsInitializedAndNotDead() &&
              process->Shutdown(content::RESULT_CODE_KILLED))); return;
        }
        auto* controller = zoom::ZoomController::FromWebContents(found);
        const auto mode = controller ? controller->zoom_mode() : zoom::ZoomController::ZOOM_MODE_DEFAULT;
        Reply(id, true, base::Value(base::DictValue()
            .Set("percent", percent(content::HostZoomMap::GetZoomLevel(found)))
            .Set("mode", mode == zoom::ZoomController::ZOOM_MODE_MANUAL ? "manual"
                : mode == zoom::ZoomController::ZOOM_MODE_ISOLATED ? "isolated"
                : mode == zoom::ZoomController::ZOOM_MODE_DISABLED ? "disabled" : "default")
            .Set("width", found->GetContainerBounds().width())
            .Set("url", found->GetVisibleURL().spec())
            .Set("crashed", found->IsCrashed()))); return;
      }
      Reply(id, false, base::Value("Invalid page zoom test operation.")); return;
    }
    // The operating system's open-file path, exactly as AppController hands
    // it over (application:openURLs: -> OpenExternalLink).
    if (quiet_method == "testOpenLocalFile" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      Reply(id, true, base::Value(OpenExternalLink(GURL(quiet_args[0].GetString())))); return;
    }
    if (quiet_method == "testFocusTabContents" || quiet_method == "testNavigateTabAnyScheme") {
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      auto reply = [&](bool success, base::Value value) { Reply(id, success, std::move(value)); };
      if (quiet_method == "testFocusTabContents" && quiet_args.size() == 1 && quiet_args[0].is_int()) {
        for (int i = 0; i < model->count(); ++i) {
          auto* target = model->GetWebContentsAt(i);
          if (sessions::SessionTabHelper::IdForTab(target).id() != quiet_args[0].GetInt()) continue;
          target->Focus();
          reply(true, base::Value(true)); return;
        }
        reply(false, base::Value("Tab unavailable.")); return;
      }
      if (quiet_method == "testNavigateTabAnyScheme" && quiet_args.size() == 2 &&
          quiet_args[0].is_int() && quiet_args[1].is_string()) {
        const GURL url(quiet_args[1].GetString());
        if (!url.is_valid()) {
          reply(false, base::Value("Navigation requires a valid URL.")); return;
        }
        for (int i = 0; i < model->count(); ++i) {
          auto* target = model->GetWebContentsAt(i);
          if (sessions::SessionTabHelper::IdForTab(target).id() != quiet_args[0].GetInt()) continue;
          target->GetController().LoadURL(url, content::Referrer(),
              ui::PAGE_TRANSITION_TYPED, std::string());
          reply(true, base::Value()); return;
        }
        reply(false, base::Value("Tab unavailable.")); return;
      }
      reply(false, base::Value("Invalid test tab operation arguments.")); return;
    }
    if (quiet_method == "patronCalloutDismissedAt") {
      auto* prefs = g_browser_process->local_state();
      if (quiet_args.size() == 1 && quiet_args[0].is_double()) {
        const double ms = quiet_args[0].GetDouble();
        if (!std::isfinite(ms) || std::trunc(ms) != ms || std::abs(ms) > 9007199254740991.0) {
          reject("Timestamp must be a safe integer."); return;
        }
        prefs->SetInt64(kPatronCalloutDismissedAtPref, static_cast<int64_t>(ms));
      } else if (quiet_args.size() == 1 && quiet_args[0].is_int()) {
        prefs->SetInt64(kPatronCalloutDismissedAtPref, quiet_args[0].GetInt());
      } else if (!quiet_args.empty()) {
        reject("Expected one integer timestamp or no arguments."); return;
      }
      Reply(id, true, base::Value(static_cast<double>(prefs->GetInt64(kPatronCalloutDismissedAtPref))));
      return;
    }
    // Shipping's setBlancmailPromoState and blancmailPromoState hooks
    // (F35-20/21): [minimized, enabled] sets them, no arguments reads them.
    if (quiet_method == "blancmailPromoState") {
      auto* prefs = g_browser_process->local_state();
      if (quiet_args.size() == 2 && quiet_args[0].is_bool() && quiet_args[1].is_bool()) {
        BlancmailPromoTestOff() = !quiet_args[1].GetBool();
        prefs->SetBoolean(kBlancmailPromoMinimizedPref, quiet_args[0].GetBool());
      } else if (!quiet_args.empty()) {
        reject("Expected minimized and enabled booleans, or no arguments."); return;
      }
      Reply(id, true, base::Value(base::DictValue()
          .Set("minimized", prefs->GetBoolean(kBlancmailPromoMinimizedPref))
          .Set("enabled", !BlancmailPromoTestOff())));
      return;
    }
    if (quiet_method == "setLaunchSunrise" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      const bool enabled = quiet_args[0].GetBool();
      g_browser_process->local_state()->SetBoolean(kLaunchSunrisePref, enabled);
      auto& state = LaunchSunrise();
      state.start = base::TimeTicks::Now();
      state.spent = false;
      state.asked.clear();
      Reply(id, true, base::Value(enabled)); return;
    }
    // Seeds six real, ranked Billboard sites (F35 Billboard history-seeding
    // test op). Each visit is a genuine ui::PAGE_TRANSITION_TYPED navigation,
    // the only transition type HistoryBackend::CalculateSegmentID credits
    // toward a "most visited" segment; chrome.history.addUrl()'s plain
    // AddPage(url, time, source) overload defaults to PAGE_TRANSITION_LINK,
    // which is never scored and would leave TopSites empty.
    if (quiet_method == "seedBillboardHistory" && quiet_args.empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      Profile* profile = owner ? owner->browser->GetProfile() : nullptr;
      if (!profile || profile->IsOffTheRecord()) {
        reject("Billboard history seeding requires a regular profile."); return;
      }
      auto* history = HistoryServiceFactory::GetForProfile(
          profile, ServiceAccessType::EXPLICIT_ACCESS);
      auto top_sites = TopSitesFactory::GetForProfile(profile);
      auto* favicon_service = FaviconServiceFactory::GetForProfile(
          profile, ServiceAccessType::EXPLICIT_ACCESS);
      if (!history || !top_sites || !favicon_service) {
        reject("History, Top Sites or Favicons unavailable."); return;
      }
      struct BillboardSeed { const char* host; const char* path; int visits; const char* title; };
      // cnet.com's path is an article, not the bare domain: the pinned-page
      // step (newtab-layouts.steps.js) asserts the site's last-visited URL
      // matches ^https://cnet\.com/article/. Every title here is asserted
      // verbatim by that same step file for youtube.com and cnet.com; the
      // other four aren't checked by name but get a real title anyway.
      static constexpr BillboardSeed kSeeds[] = {
          {"youtube.com", "/", 12, "YouTube – videos worth watching"},
          {"cnet.com", "/article/1", 9, "CNET – technology news and reviews"},
          {"wikipedia.org", "/", 7, "Wikipedia – the free encyclopedia"},
          {"github.com", "/", 5, "GitHub – build and ship software"},
          {"nytimes.com", "/", 3, "The New York Times – breaking news"},
          {"weather.com", "/", 1, "The Weather Channel – forecast"}};
      SkBitmap bitmap;
      bitmap.allocN32Pixels(16, 16);
      bitmap.eraseColor(SK_ColorBLUE);
      const std::optional<std::vector<uint8_t>> png =
          gfx::PNGCodec::EncodeBGRASkBitmap(bitmap, /*discard_transparency=*/false);
      const auto bitmap_data = base::MakeRefCounted<base::RefCountedBytes>(png.value());
      const base::Time now = base::Time::Now();
      int minutes_ago = 0;
      std::set<std::string> expected;
      for (const auto& seed : kSeeds) {
        expected.insert(seed.host);
        const GURL url(std::string("https://") + seed.host + seed.path);
        for (int i = 0; i < seed.visits; ++i) {
          history->AddPage(url, now - base::Minutes(++minutes_ago),
              /*context_id=*/0, /*nav_entry_id=*/0, /*referrer=*/GURL(),
              history::RedirectList(), ui::PAGE_TRANSITION_TYPED,
              history::VisitSource::SOURCE_BROWSED,
              history::VisitResponseCodeCategory::kNot404,
              /*did_replace_entry=*/false);
        }
        history->SetPageTitle(url, base::UTF8ToUTF16(std::string(seed.title)));
        favicon_service->MergeFavicon(url, GURL(url.spec() + "favicon.ico"),
            favicon_base::IconType::kFavicon, bitmap_data, gfx::Size(16, 16));
      }
      history->FlushForTest(base::BindOnce(&Handler::SeedBillboardHistorySync,
          weak_factory_.GetWeakPtr(), id, history, top_sites, std::move(expected), 0));
      return;
    }
    if (quiet_method == "seedBillboardOverflowHistory" && quiet_args.empty()) {
      auto* profile = Profile::FromWebUI(web_ui());
      auto* history = profile->IsOffTheRecord() ? nullptr : HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS);
      if (!history) { reject("History unavailable"); return; }
      const auto now = base::Time::Now();
      for (int rank = 0; rank < 60; ++rank) {
        const auto host = "site-" + base::NumberToString(rank) + ".example";
        const GURL url("https://" + host + "/");
        for (int visit = 0; visit < 2 * (60 - rank); ++visit)
          history->AddPage(url, now - base::Seconds(visit + 1), 0, 0, GURL(), history::RedirectList(),
              ui::PAGE_TRANSITION_TYPED, history::VisitSource::SOURCE_BROWSED,
              history::VisitResponseCodeCategory::kNot404, false);
        history->SetPageTitle(url, base::UTF8ToUTF16(host));
      }
      history->FlushForTest(base::BindOnce([](base::WeakPtr<Handler> self, std::string id, history::HistoryService* history) {
        if (!self) return;
        history->QueryMostVisitedURLs(5000, base::BindOnce([](base::WeakPtr<Handler> self, std::string id, history::MostVisitedURLList sites) {
          if (!self) return;
          base::ListValue hidden;
          int rank = 0;
          for (const auto& site : sites) {
            if (!base::EndsWith(site.url.host(), ".example")) continue;
            if (site.url.host() != "site-" + base::NumberToString(rank++) + ".example") {
              self->Reply(id, false, base::Value("Native history ranking mismatch")); return;
            }
            if (hidden.size() < 48) hidden.Append(site.url.host());
          }
          self->Reply(id, rank == 60, rank == 60 ? base::Value(std::move(hidden)) : base::Value("Incomplete native ranking"));
        }, self, id), &self->billboard_seed_tracker_);
      }, weak_factory_.GetWeakPtr(), id, history));
      return;
    }
    // F9-3: a seeded favorite's own page never really loads in the offline
    // fixture (every proxied request is refused), so it never earns a real
    // favicon the way a production visit does. Seeds one directly via
    // FaviconService, the same MergeFavicon pattern as Billboard above;
    // bookmarks::BookmarkModel::GetFavicon reads from the same database.
    // FaviconServiceImpl::MergeFavicon forwards to HistoryService::
    // MergeFavicon, which (like AddPage/DeleteURLs) just posts to the
    // backend sequence — flush before replying, or a reader racing ahead of
    // that write (BookmarkModel's first GetFavicon for this node, which can
    // cache a negative result) sees nothing there yet.
    if (quiet_method == "moveGroupToSpaceByName" && quiet_args.size() == 2 && quiet_args[1].is_string()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* model = owner ? owner->browser->GetTabStripModel() : nullptr;
      std::optional<tab_groups::TabGroupId> group;
      if (model && quiet_args[0].is_string()) for (const auto& candidate : GroupsInOrder(model))
        if (base::i18n::ToLower(GroupVisuals(model, candidate)->title()) ==
            base::i18n::ToLower(base::UTF8ToUTF16(quiet_args[0].GetString()))) { group = candidate; break; }
      if (!group) {
        Reply(id, true, base::Value(base::DictValue().Set("ok", false).Set("error", "refused").Set("movedCount", 0)));
        return;
      }
      base::ListValue args;
      args.Append(group->ToString());
      args.Append(quiet_args[1].Clone()); args.Append(false);
      Handle(base::ListValue().Append(id).Append("spaceMoveGroup")
          .Append(std::move(args)));
      return;
    }

    if (quiet_method == "seedFavicon" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      Profile* profile = owner ? owner->browser->GetProfile() : nullptr;
      if (!profile || profile->IsOffTheRecord()) {
        reject("Favicon seeding requires a regular profile."); return;
      }
      const GURL url(quiet_args[0].GetString());
      if (!url.is_valid() || !url.SchemeIsHTTPOrHTTPS()) {
        reject("Favicon seeding needs a valid http(s) URL."); return;
      }
      auto* history = HistoryServiceFactory::GetForProfile(
          profile, ServiceAccessType::EXPLICIT_ACCESS);
      auto* favicon_service = FaviconServiceFactory::GetForProfile(
          profile, ServiceAccessType::EXPLICIT_ACCESS);
      if (!history || !favicon_service) { reject("History or Favicons unavailable."); return; }
      SkBitmap bitmap;
      bitmap.allocN32Pixels(16, 16);
      bitmap.eraseColor(SK_ColorBLUE);
      const std::optional<std::vector<uint8_t>> png =
          gfx::PNGCodec::EncodeBGRASkBitmap(bitmap, /*discard_transparency=*/false);
      favicon_service->MergeFavicon(url, GURL(url.spec() + "favicon.ico"),
          favicon_base::IconType::kFavicon,
          base::MakeRefCounted<base::RefCountedBytes>(png.value()), gfx::Size(16, 16));
      history->FlushForTest(base::BindOnce(
          [](base::WeakPtr<Handler> self, std::string id) {
            if (self) self->Reply(id, true, base::Value(true));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    // F32: the live counterpart of sessionWindows's ordinal labels (see its
    // comment there) -- every currently open window's Island host target
    // id, ordered by ascending SessionID. windowRuntimes() maps each CDP
    // target it already knows about to its position in this list
    // ("primary" for index 0, "window-N" after) instead of reporting the
    // target id directly, so a window's reported id stays meaningful
    // across a relaunch, when every target id is freshly reassigned.
    if (quiet_method == "windowOrdinals" && quiet_args.empty()) {
      std::vector<std::pair<int32_t, std::string>> live;
      for (auto* owner : Owner::Live()) {
        if (owner->view) {
          live.emplace_back(owner->browser->GetSessionID().id(),
              content::DevToolsAgentHost::GetOrCreateFor(
                  owner->view->GetWebContents())->GetId());
        }
      }
      std::sort(live.begin(), live.end());
      base::ListValue ordered;
      for (const auto& [session_id, target_id] : live) ordered.Append(target_id);
      Reply(id, true, base::Value(std::move(ordered)));
      return;
    }
    if (quiet_method == "quietSyncSnapshot" && quiet_args.empty()) {
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile();
      PublishSyncTabs(profile);
      auto* service = blanc::DesktopSyncService::ForProfile(profile);
      auto accepted = service ? base::JSONReader::Read(
          service->AcceptedTabsForTesting(), base::JSON_PARSE_RFC) : std::nullopt;
      Reply(id, true, accepted ? std::move(*accepted) : base::Value()); return;
    }
    // Test-only clock input. Production eligibility and final guards still run.
    if (quiet_method == "quietIdleAge" && quiet_args.size() == 2 &&
        quiet_args[0].is_int() && quiet_args[1].is_int() && quiet_args[1].GetInt() >= 0) {
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      for (int i = 0; i < model->count(); ++i) {
        auto* tab = model->GetWebContentsAt(i);
        if (sessions::SessionTabHelper::IdForTab(tab).id() != quiet_args[0].GetInt()) continue;
        test_quiet_ages_[quiet_args[0].GetInt()] = quiet_args[1].GetInt();
        Reply(id, true, base::Value(true)); return;
      }
      reject("Unknown quiet clock tab."); return;
    }
    if (quiet_method == "heldQuietRaceStart" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* hold = SpaceHold::Get(owner->browser->GetProfile());
      auto* space = hold ? hold->Find(quiet_args[0].GetString()) : nullptr;
      const int active = space ? space->record.FindInt("active").value_or(-1) : -1;
      if (!space || active < 0 || static_cast<size_t>(active) >= space->tabs.size() ||
          HeldQuietPause().armed || HeldQuietPause().continuation) {
        reject("No idle held-space quiet race available."); return;
      }
      auto* tab = hold->Contents(space->tabs[active]);
      if (!tab || !HeldTabCanQuiet(tab)) { reject("Held page is protected."); return; }
      const int tab_id = sessions::SessionTabHelper::IdForTab(tab).id();
      HeldQuietPause().armed = true; LastRoomPass() = "probe-in-flight";
      QuietHeldTabs({tab->GetWeakPtr()}, 0, 0);
      Reply(id, true, base::Value(tab_id)); return;
    }
    if (quiet_method == "heldQuietRaceReady" && quiet_args.empty()) {
      Reply(id, true, base::Value(!HeldQuietPause().continuation.is_null())); return;
    }
    if (quiet_method == "heldQuietRaceResume" && quiet_args.empty()) {
      HeldQuietPause().armed = false;
      if (HeldQuietPause().continuation) std::move(HeldQuietPause().continuation).Run();
      Reply(id, true, base::Value(LastRoomPass())); return;
    }
    // Starts a real download of `url`, as the Web Store's extension installer
    // does when the second argument is true (its download source), else as an
    // ordinary page download. For the Downloads-activity test only.
    if (quiet_method == "testStartDownload" && quiet_args.size() == 2 && quiet_args[0].is_string() && quiet_args[1].is_bool()) {
      const GURL url(quiet_args[0].GetString());
      auto* manager = Profile::FromWebUI(web_ui())->GetDownloadManager();
      if (!url.SchemeIsHTTPOrHTTPS() || !manager) { Reply(id, false, base::Value("No download")); return; }
      auto params = std::make_unique<download::DownloadUrlParameters>(url,
          net::DefineNetworkTrafficAnnotation("blanc_test_download", R"(
            semantics { sender: "Blanc tests" description: "Downloads a local test page in a test build."
              trigger: "A native test asks for it." data: "None." destination: LOCAL }
            policy { cookies_allowed: NO setting: "Test builds only."
              policy_exception_justification: "Test-only." })"));
      params->set_download_source(quiet_args[1].GetBool() ? download::DownloadSource::EXTENSION_INSTALLER
                                                          : download::DownloadSource::UNKNOWN);
      manager->DownloadUrl(std::move(params));
      Reply(id, true, base::Value(true)); return;
    }
    // Every download the profile's manager holds, by source, whatever the
    // Downloads list and the Island show. For the same test.
    if (quiet_method == "testDownloadSources" && quiet_args.empty()) {
      base::ListValue sources;
      download::SimpleDownloadManager::DownloadVector all;
      Profile::FromWebUI(web_ui())->GetDownloadManager()->GetAllDownloads(&all);
      for (download::DownloadItem* item : all)
        sources.Append(item->GetDownloadSource() == download::DownloadSource::EXTENSION_INSTALLER ? "extension-installer" : "other");
      Reply(id, true, base::Value(std::move(sources))); return;
    }
    if (quiet_method == "seedDownloadsActivity" && quiet_args.size() == 1 && quiet_args[0].is_dict()) {
      utility_sheet::DownloadActivity::Get(Profile::FromWebUI(web_ui()))->test_activity = quiet_args[0].GetDict().Clone();
      Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "seedBlockedCount" && quiet_args.size() == 2 && quiet_args[0].is_int() && quiet_args[1].is_int()) {
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      for (int i = 0; i < model->count(); ++i) {
        auto* tab = model->GetWebContentsAt(i);
        if (sessions::SessionTabHelper::IdForTab(tab).id() != quiet_args[0].GetInt()) continue;
        Reply(id, true, base::Value(blanc::SeedShieldBlockedCountForTesting(tab, quiet_args[1].GetInt()))); return;
      }
      Reply(id, true, base::Value(false)); return;
    }
    if (quiet_method == "simulateMediaStarted" && quiet_args.size() == 1 && quiet_args[0].is_int()) {
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      for (int i = 0; i < model->count(); ++i) {
        auto* tab = model->GetWebContentsAt(i);
        if (sessions::SessionTabHelper::IdForTab(tab).id() != quiet_args[0].GetInt()) continue;
        SiteMuteTab::Get(tab)->NoteMediaStarted();
        Reply(id, true, base::Value(true)); return;
      }
      Reply(id, true, base::Value(false)); return;
    }
    if (quiet_method == "archiveSetting" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      const auto& value = quiet_args[0].GetString();
      if (value != "off" && value != "12h" && value != "1d" && value != "7d" && value != "30d") { reject("Invalid archive setting"); return; }
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->SetString(kTabArchivePref, value);
      Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "archiveSweep" && quiet_args.empty()) {
      RunArchiveSweep(base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::DictValue result) {
        if (self) self->Reply(id, true, base::Value(std::move(result)));
      }, weak_factory_.GetWeakPtr(), id)); return;
    }
    if (quiet_method == "archiveGrace" && quiet_args.size() == 1 && (quiet_args[0].is_int() || quiet_args[0].is_double()) && std::isfinite(quiet_args[0].GetDouble())) {
      auto* runtime = ArchiveRuntime::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile());
      runtime->grace = base::Time::FromMillisecondsSinceUnixEpoch(quiet_args[0].GetDouble());
      runtime->last_tick = base::Time::Now(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "archiveResume" && quiet_args.empty()) { OnResume(); Reply(id, true, base::Value(true)); return; }
    if (quiet_method == "archiveActivateAfterProbe" && quiet_args.size() == 1 && quiet_args[0].is_int()) {
      archive_activate_after_probe_ = quiet_args[0].GetInt(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "archiveViewedAge" && quiet_args.size() == 2 && quiet_args[0].is_int() && (quiet_args[1].is_int() || quiet_args[1].is_double()) &&
        std::isfinite(quiet_args[1].GetDouble()) && quiet_args[1].GetDouble() >= 0) {
      bool found = false;
      GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
        if (browser->GetProfile()->GetOriginalProfile() != Profile::FromWebUI(web_ui())->GetOriginalProfile()) return true;
        auto* model = browser->GetTabStripModel();
        for (int i = 0; i < model->count(); ++i) {
          auto* tab = model->GetWebContentsAt(i);
          if (sessions::SessionTabHelper::IdForTab(tab).id() == quiet_args[0].GetInt()) {
            ArchiveViewed::Get(tab)->Set(base::Time::Now() - base::Milliseconds(quiet_args[1].GetDouble())); found = true;
          }
        }
        return !found;
      });
      Reply(id, true, base::Value(found)); return;
    }
    if (quiet_method == "openMiniWindow" && quiet_args.empty()) {
#if BUILDFLAG(IS_MAC)
      Reply(id, true, base::Value(blanc::ClickDockMenuItem(65040)));
#else
      Reply(id, true, base::Value(CreateMiniWindow() != nullptr));
#endif
      return;
    }
    if (quiet_method == "expireMiniWindow" && quiet_args.size() == 1 && quiet_args[0].is_int()) {
      BrowserWindowInterface* mini = nullptr;
      for (const auto& [browser, state] : MiniWindows())
        if (state->browser && browser->GetSessionID().id() == quiet_args[0].GetInt()) mini = browser;
      Reply(id, true, base::Value(mini ? ExpireMiniWindow(mini, true) : "closed")); return;
    }
    if (quiet_method == "linkRoutes" && quiet_args.empty()) { Reply(id, true, base::Value(ReadLinkRoutes())); return; }
    if (quiet_method == "setLinkRoutes" && quiet_args.size() == 1 && quiet_args[0].is_list()) {
      Reply(id, true, base::Value(base::DictValue().Set("ok", WriteLinkRoutes(quiet_args[0].GetList())))); return;
    }
    if (quiet_method == "setLinkRoutesInApp" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      g_browser_process->local_state()->SetBoolean(kLinkRoutesInAppPref, quiet_args[0].GetBool());
      Reply(id, true, quiet_args[0].Clone()); return;
    }
    if (quiet_method == "setMiniWindowLinks" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      g_browser_process->local_state()->SetBoolean(kMiniLinksPref, quiet_args[0].GetBool());
      Reply(id, true, quiet_args[0].Clone()); return;
    }
#if BUILDFLAG(IS_MAC)
    // The system's open-URL delivery, exactly as LaunchServices hands a link
    // to the app controller (application:openURLs:).
    if (quiet_method == "systemOpenURL" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      Reply(id, true, base::Value(blanc::OpenURLsAsTheSystem(quiet_args[0].GetString()))); return;
    }
#endif
    if (quiet_method == "startupLink" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      Reply(id, true, base::Value(ClaimStartupLink(GURL(quiet_args[0].GetString())))); return;
    }
    if (quiet_method == "externalLink" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      Reply(id, true, base::Value(OpenExternalLink(GURL(quiet_args[0].GetString())))); return;
    }
    // Where Chromium's download popup and the Island's anchor for it are, in
    // screen DIPs (patch 0145, IslandPinnedActions): for the Windows and
    // Linux check, which can't list another process's popups itself.
    if (quiet_method == "downloadPopupBounds" && quiet_args.empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* browser_view = owner ? BrowserViewFor(owner) : nullptr;
      const auto rect = [](const gfx::Rect& r) {
        return base::DictValue().Set("x", r.x()).Set("y", r.y())
            .Set("width", r.width()).Set("height", r.height());
      };
      base::DictValue result;
      base::ListValue popups;
      if (browser_view && browser_view->GetWidget()) {
        result.Set("window", rect(browser_view->GetWidget()->GetWindowBoundsInScreen()));
        auto* anchor = owner->downloads_anchor.view();
        if (anchor && anchor->IsDrawn()) result.Set("anchor", rect(anchor->GetBoundsInScreen()));
        // The popup's parent is the anchor's widget: the browser window, or
        // the Island's own window on macOS.
        std::set<views::Widget*> seen;
        for (views::Widget* root : {browser_view->GetWidget(),
                                    anchor ? anchor->GetWidget() : nullptr}) {
          if (!root) continue;
          for (views::Widget* widget : views::Widget::GetAllOwnedWidgets(root->GetNativeView())) {
            if (!seen.insert(widget).second || !widget->IsVisible() || !widget->widget_delegate() ||
                widget->widget_delegate()->internal_name() != "DownloadBubbleDialog")
              continue;
            popups.Append(rect(widget->GetWindowBoundsInScreen()));
          }
        }
      }
      result.Set("popups", std::move(popups));
      Reply(id, true, base::Value(std::move(result)));
      return;
    }
    // Reading Mode's menu entries for the active tab: the page's right-click
    // item and the app menu's (Windows and Linux open that menu from the
    // Island's menu button), and with true, opening it from the right-click
    // item as a click would.
    if (quiet_method == "readingModeEntries" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* browser = owner ? owner->browser.get() : nullptr;
      auto* tab = browser ? browser->GetTabStripModel()->GetActiveWebContents() : nullptr;
      auto* browser_view = browser ? BrowserView::GetBrowserViewForBrowser(browser) : nullptr;
      auto* delegate = tab ? ContextMenuDelegate::FromWebContents(tab) : nullptr;
      if (!delegate || !browser_view || !browser_view->toolbar()) { reject("No active tab."); return; }
      const auto entry = [](ui::MenuModel* model, int command) {
        const std::function<std::optional<base::DictValue>(ui::MenuModel*)> find =
            [&](ui::MenuModel* m) -> std::optional<base::DictValue> {
          for (size_t i = 0; m && i < m->GetItemCount(); ++i) {
            if (m->GetCommandIdAt(i) == command)
              return base::DictValue().Set("label", base::UTF16ToUTF8(m->GetLabelAt(i)))
                  .Set("enabled", m->IsEnabledAt(i)).Set("visible", m->IsVisibleAt(i));
            if (auto found = find(m->GetSubmenuModelAt(i))) return found;
          }
          return std::nullopt;
        };
        auto found = find(model);
        return found ? base::Value(std::move(*found)) : base::Value();
      };
      content::ContextMenuParams params;
      params.page_url = tab->GetLastCommittedURL();
      auto menu = delegate->BuildMenu(*tab->GetPrimaryMainFrame(), params);
      auto* toolbar = browser_view->toolbar();
      AppMenuModel app_menu(toolbar, browser, toolbar->app_menu_icon_controller(),
                            AppMenuModel::GetAlertItemForRunningTutorial(browser));
      app_menu.Init();
      base::DictValue result;
      const auto& context = menu->menu_model();
      const auto context_index = context.GetIndexOfCommandId(IDC_CONTENT_CONTEXT_OPEN_IN_READING_MODE);
      result.Set("context", context_index
          ? base::Value(base::DictValue().Set("label", base::UTF16ToUTF8(context.GetLabelAt(*context_index)))
                .Set("enabled", context.IsEnabledAt(*context_index)).Set("visible", context.IsVisibleAt(*context_index)))
          : base::Value());
      result.Set("appMenu", entry(&app_menu, IDC_SHOW_READING_MODE));
      if (quiet_args[0].GetBool()) {
        if (!context_index || !context.IsEnabledAt(*context_index)) { reject("No Reading Mode item."); return; }
        menu->ExecuteCommand(IDC_CONTENT_CONTEXT_OPEN_IN_READING_MODE, 0);
      }
      Reply(id, true, base::Value(std::move(result)));
      return;
    }
    // Chromium's extension install dialog in this window: its title, and with
    // true, Add as a click would. Nothing when no dialog is showing.
    if (quiet_method == "extensionInstallDialog" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* browser_view = owner ? BrowserViewFor(owner) : nullptr;
      views::DialogDelegate* dialog = nullptr;
      views::Widget* dialog_widget = nullptr;
      bool in_island = false;
      base::ListValue others;
      // The browser window's own windows, and on macOS the Island's window's.
      std::set<views::Widget*> seen;
      auto* island = owner && owner->view ? owner->view->GetWidget() : nullptr;
      for (views::Widget* root : {browser_view ? browser_view->GetWidget() : nullptr, island}) {
        if (!root) continue;
        for (views::Widget* widget : views::Widget::GetAllOwnedWidgets(root->GetNativeView())) {
          if (!seen.insert(widget).second || widget == root) continue;
          auto* delegate = widget->widget_delegate() ? widget->widget_delegate()->AsDialogDelegate() : nullptr;
          auto* contents = delegate ? delegate->GetContentsView() : nullptr;
          const std::string name = contents ? std::string(contents->GetClassName()) : widget->GetName();
          if (widget->IsVisible() && name == "ExtensionInstallDialogView") {
            dialog = delegate; dialog_widget = widget;
            in_island = root == island && island != browser_view->GetWidget();
          }
          else others.Append(name + (widget->IsVisible() ? "" : " (hidden)") +
                             (root == island && island != browser_view->GetWidget() ? " in the Island's window" : ""));
        }
      }
      // Nothing when no dialog shows; the window's other visible windows, by
      // name, so a check can say what showed instead.
      if (!dialog) {
        Reply(id, true, others.empty() ? base::Value() : base::Value(base::DictValue().Set("others", std::move(others))));
        return;
      }
      const auto title = base::UTF16ToUTF8(dialog->GetWindowTitle());
      // Chromium enables Add only after a short delay, so a stray click can't
      // install anything; Add is pressed only once a person could press it.
      const bool add_enabled = dialog->IsDialogButtonEnabled(ui::mojom::DialogButton::kOk);
      if (quiet_args[0].GetBool()) {
        if (!add_enabled) { reject("Add is not enabled yet."); return; }
        dialog->AcceptDialog();
      }
      const auto box = dialog_widget->GetWindowBoundsInScreen();
      const auto window = browser_view->GetWidget()->GetWindowBoundsInScreen();
      Reply(id, true, base::Value(base::DictValue().Set("title", title).Set("inIslandWindow", in_island).Set("addEnabled", add_enabled)
          .Set("bounds", base::DictValue().Set("x", box.x()).Set("y", box.y()).Set("width", box.width()).Set("height", box.height()))
          .Set("window", base::DictValue().Set("x", window.x()).Set("y", window.y()).Set("width", window.width()).Set("height", window.height()))));
      return;
    }
    // Only the reload prompt identified by its own Views button, never an
    // unrelated dialog that happens to have taken focus in this browser.
    if (quiet_method == "extensionReloadPrompt") {
      if (quiet_args.size() == 1 && quiet_args[0].is_string() &&
          quiet_args[0].GetString() == "watching") {
        Reply(id, true, base::Value(static_cast<bool>(reload_prompt_shown_)));
        return;
      }
      auto* widget = reload_prompt_.GetSource();
      if (!quiet_args.empty()) {
        if (quiet_args.size() != 1 || !quiet_args[0].is_string() ||
            quiet_args[0].GetString() != "cancel") {
          Reply(id, false, base::Value("Expected cancel."));
          return;
        }
        // ui/views/window/dialog_delegate.h. Use the prompt's own Cancel
        // action. Closing it can synchronously destroy the observed widget.
        auto* delegate = widget && widget->IsVisible() && widget->IsActive()
            ? widget->widget_delegate() : nullptr;
        auto* dialog = delegate ? delegate->AsDialogDelegate() : nullptr;
        if (!dialog || !dialog->IsDialogButtonEnabled(ui::mojom::DialogButton::kCancel)) {
          Reply(id, false, base::Value("No active reload prompt with Cancel enabled."));
          return;
        }
        dialog->CancelDialog();
        Reply(id, true, base::Value(true));
        return;
      }
      Reply(id, true, widget ? base::Value(base::DictValue()
          .Set("active", widget->IsActive()).Set("visible", widget->IsVisible()))
          : base::Value());
      return;
    }
    // Exercise the real terminated registry state without killing a renderer.
    if (quiet_method == "terminateTestExtension" && quiet_args.size() == 1 &&
        quiet_args[0].is_string()) {
      auto* original = Profile::FromWebUI(web_ui())->GetOriginalProfile();
      const auto& key = quiet_args[0].GetString();
      auto* registry = extensions::ExtensionRegistry::Get(original);
      const auto* fixture = registry->enabled_extensions().GetByID(key);
      if (!fixture || !extensions::Manifest::IsUnpackedLocation(fixture->location()) ||
          fixture->name() != "Blanc dialog fixture") {
        Reply(id, false, base::Value("Expected the unpacked dialog fixture."));
        return;
      }
      // extensions/browser/extension_registrar.h
      extensions::ExtensionRegistrar::Get(original)->TerminateExtension(key);
      Reply(id, true, base::Value(registry->terminated_extensions().Contains(key)));
      return;
    }
    // An installed extension in this window's profile: its name and whether
    // it is enabled. Nothing when it isn't installed.
    if (quiet_method == "extensionInstalled" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* registry = extensions::ExtensionRegistry::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile());
      const auto* extension = registry->GetInstalledExtension(quiet_args[0].GetString());
      Reply(id, true, extension ? base::Value(base::DictValue().Set("name", extension->name())
          .Set("enabled", registry->enabled_extensions().Contains(extension->id()))) : base::Value());
      return;
    }
    // The Island's Extensions button: the color each state's icon is drawn
    // in, read from the drawn icon itself, so a check can compare it with the
    // Island's own buttons. That is the commonest color among the stroke's
    // solid pixels (at least half the most opaque one's alpha): where strokes
    // cross, a translucent ink adds up, so the most opaque pixel isn't it.
    // Nothing without a button.
    if ((quiet_method == "extensionsButtonInk" || quiet_method == "extensionsButtonState") &&
        quiet_args.empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* browser_view = owner ? BrowserViewFor(owner) : nullptr;
      auto* container = browser_view && browser_view->toolbar()
          ? browser_view->toolbar()->extensions_container_for_testing() : nullptr;
      auto* button = container ? container->GetExtensionsButton() : nullptr;
      if (!button || !button->GetWidget()) { Reply(id, true, base::Value()); return; }
      if (quiet_method == "extensionsButtonState") {
        Reply(id, true, ExtensionsButtonState(button));
        return;
      }
      auto ink = [button](views::Button::ButtonState state) {
        const SkBitmap bitmap = button->GetImage(state).GetRepresentation(1.0f).GetBitmap();
        unsigned top = 0;
        for (int y = 0; y < bitmap.height(); ++y) {
          for (int x = 0; x < bitmap.width(); ++x)
            top = std::max(top, SkColorGetA(bitmap.getColor(x, y)));
        }
        std::map<SkColor, int> counts;
        for (int y = 0; y < bitmap.height(); ++y) {
          for (int x = 0; x < bitmap.width(); ++x) {
            const SkColor c = bitmap.getColor(x, y);
            if (top && SkColorGetA(c) * 2 >= top) ++counts[c];
          }
        }
        SkColor best = SK_ColorTRANSPARENT;
        int most = 0;
        for (const auto& [color, count] : counts) {
          if (count > most) { most = count; best = color; }
        }
        return base::StringPrintf("#%02X%02X%02X%02X", SkColorGetR(best), SkColorGetG(best),
                                  SkColorGetB(best), SkColorGetA(best));
      };
      Reply(id, true, base::Value(base::DictValue()
          .Set("normal", ink(views::Button::STATE_NORMAL))
          .Set("hovered", ink(views::Button::STATE_HOVERED))
          .Set("inIslandWindow", button->GetWidget() != browser_view->GetWidget())));
      return;
    }
    if (quiet_method == "focusedWindowTitle" && quiet_args.empty()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->GetActiveBrowser();
      auto* page = browser ? browser->GetTabStripModel()->GetActiveWebContents() : nullptr;
      Reply(id, true, page ? base::Value(base::UTF16ToUTF8(page->GetTitle())) : base::Value()); return;
    }
    // The protected-video notice: the Electron app's presence, what Open in
    // Blanc would have handed off, and a clean slate between checks.
    if (quiet_method == "setProtectedMediaBlancInstalled" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      TestElectronBlancInstalled() = quiet_args[0].GetBool(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "setPlayerInstallTest" && quiet_args.size() == 1 && quiet_args[0].is_dict()) {
      const bool set = blanc::player::SetPlayerInstallTest(quiet_args[0].GetDict(), base::BindRepeating([] {
        TestBlancPlayerInstalled() = true;
      }));
      RefreshAllOwners();
      Reply(id, true, base::Value(set));
      return;
    }
    if (quiet_method == "playerInstallStatus" && quiet_args.empty()) {
      auto status = blanc::player::PlayerInstallStatusForTest();
      status.Set("installed", BlancPlayerAvailable());
      status.Set("supported", blanc::player::PlayerInstallSupported());
      Reply(id, true, base::Value(std::move(status)));
      return;
    }
    if (quiet_method == "startPlayerInstall" && quiet_args.empty()) {
      const bool supported = blanc::player::PlayerInstallSupported();
      if (supported) blanc::player::StartPlayerInstall(base::BindOnce([](bool) { RefreshAllOwners(); }));
      Reply(id, true, base::Value(supported));
      return;
    }
    if (quiet_method == "cancelPlayerInstall" && quiet_args.empty()) {
      blanc::player::CancelPlayerInstall();
      Reply(id, true, base::Value(true));
      return;
    }
    if (quiet_method == "setProtectedMediaPlayerInstalled" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      TestBlancPlayerInstalled() = quiet_args[0].GetBool(); RefreshAllOwners(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "setProtectedMediaChannel" && quiet_args.size() == 1 &&
        (quiet_args[0].is_none() || quiet_args[0].is_string())) {
      TestProtectedChannel() = quiet_args[0].is_string() ? std::optional(quiet_args[0].GetString()) : std::nullopt;
      RefreshAllOwners(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "playerSites" && quiet_args.empty()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->GetActiveBrowser();
      Reply(id, true, base::Value(ReadPlayerSites(browser ? browser->GetProfile() : nullptr))); return;
    }
    if (quiet_method == "removePlayerSite" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->GetActiveBrowser();
      Reply(id, true, base::Value(RemovePlayerSite(browser ? browser->GetProfile() : nullptr, quiet_args[0].GetString())));
      return;
    }
    if (quiet_method == "setPlayerSites" && quiet_args.size() == 1 && quiet_args[0].is_list()) {
      auto* browser = GlobalBrowserCollection::GetInstance()->GetActiveBrowser();
      Profile* profile = browser ? browser->GetProfile()->GetOriginalProfile() : nullptr;
      if (profile) profile->GetPrefs()->SetList(kPlayerSitesPref, quiet_args[0].GetList().Clone());
      Reply(id, true, base::Value(profile != nullptr)); return;
    }
    if (quiet_method == "setProtectedMediaHandoffFails" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      TestProtectedHandoffFails() = quiet_args[0].GetBool(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "protectedMediaHandoffs" && quiet_args.empty()) {
      Reply(id, true, base::Value(TestProtectedHandoffs().Clone())); return;
    }
    if (quiet_method == "resetProtectedMedia" && quiet_args.empty()) {
      ProtectedMediaDismissed().clear(); TestProtectedHandoffs().clear();
      blanc::player::TestVideoServices().clear(); blanc::player::TestMusicServices().clear();
      Reply(id, true, base::Value(true)); return;
    }
    // The Blanc Player handoff's pure rules (player_handoff_rules.h).
    if (quiet_method == "playerSiteFor" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto site = blanc::player::AlwaysSiteFor(GURL(quiet_args[0].GetString()));
      Reply(id, true, site ? base::Value(*site) : base::Value()); return;
    }
    if (quiet_method == "cleanPlayerSites" && quiet_args.size() == 1 && quiet_args[0].is_list()) {
      Reply(id, true, base::Value(blanc::player::CleanPlayerSites(quiet_args[0].GetList()))); return;
    }
    if (quiet_method == "playerCommandFromDesktopEntry" && quiet_args.size() == 2 && quiet_args[0].is_string() &&
        quiet_args[1].is_string()) {
      auto command = blanc::player::PlayerCommandFromDesktopEntry(quiet_args[0].GetString(), GURL(quiet_args[1].GetString()));
      base::ListValue list;
      if (command) for (const auto& arg : *command) list.Append(arg);
      Reply(id, true, command ? base::Value(std::move(list)) : base::Value()); return;
    }
#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN)
#if BUILDFLAG(IS_MAC)
    if (quiet_method == "checkPlayerAppSignature" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* check = &blanc::player::CheckPlayerAppSignature;
#else
    if (quiet_method == "checkPlayerInstallerSignature" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* check = &blanc::player::CheckPlayerInstallerSignature;
#endif
      base::ThreadPool::PostTaskAndReplyWithResult(
          FROM_HERE, {base::MayBlock()},
          base::BindOnce(check, base::FilePath::FromUTF8Unsafe(quiet_args[0].GetString())),
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, bool valid) {
            if (self) self->Reply(id, true, base::Value(valid));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
#endif
    if (quiet_method == "blancPlayerLocation" && quiet_args.empty()) {
      auto location = blanc::player::BlancPlayerLocationForTest();
      Reply(id, true, location ? base::Value(*location) : base::Value()); return;
    }
    if (quiet_method == "addSharedVideoSiteForTest" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      blanc::player::TestSharedVideoSites().insert(quiet_args[0].GetString()); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "addMusicServiceForTest" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      blanc::player::TestMusicServices().insert(quiet_args[0].GetString()); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "addVideoServiceForTest" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      blanc::player::TestVideoServices().insert(quiet_args[0].GetString()); Reply(id, true, base::Value(true)); return;
    }
    // The Electron profile importer (profile_import.inc): run it on a folder,
    // and read back what it wrote.
    if (quiet_method == "profileImportRun" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* personal = g_browser_process->profile_manager()->GetProfileByPath(
          g_browser_process->profile_manager()->user_data_dir().AppendASCII("Default"));
      if (!personal) { reject("The first profile is not loaded."); return; }
      ProfileImport::Get()->Start(base::FilePath::FromUTF8Unsafe(quiet_args[0].GetString()), personal,
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::Value result) {
            if (self) self->Reply(id, true, std::move(result));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (quiet_method == "profileImportState" && quiet_args.empty()) {
      Reply(id, true, base::Value(g_browser_process->local_state()->GetDict(kProfileImportPref).Clone())); return;
    }
    if (quiet_method == "profileImportPrefs" && quiet_args.size() == 1 && quiet_args[0].is_list()) {
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile();
      base::DictValue values;
      for (const auto& name : quiet_args[0].GetList()) {
        if (!name.is_string()) continue;
        PrefService* store = profile->GetPrefs()->FindPreference(name.GetString()) ? profile->GetPrefs() : g_browser_process->local_state();
        if (const auto* pref = store->FindPreference(name.GetString())) values.Set(name.GetString(), pref->GetValue()->Clone());
      }
      Reply(id, true, base::Value(base::DictValue().Set("prefs", std::move(values))
          .Set("synced", blanc::ReadDesktopSyncSettings(profile)))); return;
    }
    if (quiet_method == "profileImportWindows" && quiet_args.empty()) {
      base::ListValue windows;
      for (auto* owner : Owner::Live()) {
        if (!owner->browser || !IsIslandWindow(owner->browser)) continue;
        auto* model = owner->browser->GetTabStripModel();
        base::ListValue tabs;
        for (int i = 0; i < model->count(); ++i) {
          auto* tab = model->GetWebContentsAt(i);
          auto row = base::DictValue().Set("url", tab->GetVisibleURL().spec())
              .Set("title", base::UTF16ToUTF8(tab->GetTitle())).Set("pinned", TabPinned(model, i))
              .Set("active", i == model->active_index()).Set("quiet", TabAsleep(tab))
              .Set("customTitle", CustomTabName(tab)).Set("pinnedHomeUrl", PinnedHome(tab))
              .Set("restricted", HasInheritedDocumentPolicy(tab));
          // The saved title, which a tab keeps until its page loads.
          if (auto* entry = tab->GetController().GetLastCommittedEntry(); entry && tab->GetController().NeedsReload()) {
            row.Set("title", base::UTF16ToUTF8(entry->GetTitle()));
          }
          row.Set("entries", tab->GetController().GetEntryCount());
          const auto group = model->GetTabGroupForTab(i);
          const auto* visuals = group ? GroupVisuals(model, *group) : nullptr;
          row.Set("group", visuals ? base::Value(base::UTF16ToUTF8(visuals->title())) : base::Value());
          row.Set("groupColor", visuals ? base::Value(GroupColor(visuals->color())) : base::Value());
          const auto split = model->GetSplitForTab(i);
          row.Set("split", split ? base::Value(split->ToString()) : base::Value());
          tabs.Append(std::move(row));
        }
        windows.Append(base::DictValue().Set("tabs", std::move(tabs))
            .Set("profile", owner->browser->GetProfile()->GetOriginalProfile()->GetPath().BaseName().AsUTF8Unsafe()));
      }
      Reply(id, true, base::Value(std::move(windows))); return;
    }
    if (quiet_method == "profileImportFavorites" && quiet_args.empty()) {
      auto* model = LoadedBookmarkModel(GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile());
      base::ListValue rows;
      if (const auto* root = model ? model->other_node() : nullptr) {
        // Folders first hold their own entries; the reader lists each entry
        // with its folder, in the order the importer added them.
        std::vector<std::pair<base::Time, base::ListValue>> ordered;
        const auto add = [&](const bookmarks::BookmarkNode* node, const bookmarks::BookmarkNode* folder) {
          ordered.emplace_back(node->date_added(), base::ListValue().Append(node->url().spec())
              .Append(base::UTF16ToUTF8(node->GetTitle()))
              .Append(folder ? base::Value(base::UTF16ToUTF8(folder->GetTitle())) : base::Value()));
        };
        for (const bookmarks::BookmarkNode* child : blanc::favorites::ChildNodes(root)) {
          if (child->is_url()) { add(child, nullptr); continue; }
          for (const bookmarks::BookmarkNode* inner : blanc::favorites::ChildNodes(child)) if (inner->is_url()) add(inner, child);
        }
        std::ranges::stable_sort(ordered, {}, [](const auto& row) { return row.first; });
        for (auto& row : ordered) rows.Append(std::move(row.second));
      }
      Reply(id, true, base::Value(std::move(rows))); return;
    }
    if (quiet_method == "profileImportProfiles" && quiet_args.empty()) {
      base::ListValue rows;
      for (auto* entry : g_browser_process->profile_manager()->GetProfileAttributesStorage().GetAllProfilesAttributes()) {
        rows.Append(base::DictValue().Set("name", base::UTF16ToUTF8(entry->GetLocalProfileName()))
            .Set("directory", entry->GetPath().BaseName().AsUTF8Unsafe()));
      }
      Reply(id, true, base::Value(std::move(rows))); return;
    }
    if (quiet_method == "profileImportPermission" && quiet_args.size() == 2 && quiet_args[0].is_string() && quiet_args[1].is_string()) {
      const std::string& kind = quiet_args[1].GetString();
      const auto type = kind == "microphone" ? ContentSettingsType::MEDIASTREAM_MIC
          : kind == "camera" ? ContentSettingsType::MEDIASTREAM_CAMERA
          : kind == "geolocation" ? ContentSettingsType::GEOLOCATION : ContentSettingsType::NOTIFICATIONS;
      const GURL origin(quiet_args[0].GetString());
      auto* map = HostContentSettingsMapFactory::GetForProfile(
          GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile());
      const auto setting = map->GetContentSetting(origin, origin, type);
      Reply(id, true, base::Value(setting == CONTENT_SETTING_ALLOW ? "allow" : setting == CONTENT_SETTING_BLOCK ? "deny" : "ask")); return;
    }
    // The stand-in for Electron's Keychain password; a test launch reads no
    // real Keychain item (profile_import.inc).
    if (quiet_method == "setImportSafeStoragePassword" && quiet_args.size() == 1) {
      if (quiet_args[0].is_string()) TestSafeStoragePassword() = quiet_args[0].GetString();
      else TestSafeStoragePassword().reset();
      Reply(id, true, base::Value(true)); return;
    }
    // A Sync folder of the first profile (the staging folder or the live one):
    // its stores, sync.json without the key, and the key as the fork's own
    // protection opens it.
    if (quiet_method == "profileImportSyncFiles" && quiet_args.size() == 1 && quiet_args[0].is_string() &&
        (quiet_args[0].GetString() == kImportSyncStaging || quiet_args[0].GetString() == "BlancSync")) {
      const base::FilePath dir = g_browser_process->profile_manager()->user_data_dir()
          .AppendASCII("Default").AppendASCII(quiet_args[0].GetString());
      base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
          base::BindOnce([](base::FilePath dir) {
            base::ListValue names;
            std::vector<std::string> sorted;
            base::FileEnumerator files(dir, false, base::FileEnumerator::FILES, FILE_PATH_LITERAL("*.json"));
            for (auto path = files.Next(); !path.empty(); path = files.Next()) sorted.push_back(path.BaseName().AsUTF8Unsafe());
            std::ranges::sort(sorted);
            for (auto& name : sorted) names.Append(std::move(name));
            std::string text;
            auto sync = base::ReadFileToString(dir.AppendASCII("sync.json"), &text) ? base::JSONReader::ReadDict(text, base::JSON_PARSE_RFC) : std::nullopt;
            return base::DictValue().Set("files", std::move(names)).Set("ready", base::PathExists(dir.AppendASCII("ready")))
                .Set("sync", sync ? base::Value(std::move(*sync)) : base::Value());
          }, dir),
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::DictValue read) {
            std::string sealed;
            if (auto* sync = read.FindDict("sync")) {
              if (const auto* found = sync->FindString("protectedKey")) sealed = *found;
              sync->Remove("protectedKey");
            }
            read.Set("hasKey", !sealed.empty());
            const auto bytes = base::Base64Decode(sealed);
            if (sealed.empty() || !bytes || !g_browser_process->os_crypt_async()) {
              read.Set("key", base::Value());
              if (self) self->Reply(id, true, base::Value(std::move(read)));
              return;
            }
            g_browser_process->os_crypt_async()->GetInstance(base::BindOnce(
                [](base::WeakPtr<Handler> self, std::string id, base::DictValue read, std::vector<uint8_t> bytes,
                   scoped_refptr<os_crypt_async::Encryptor> encryptor) {
                  const auto plain = encryptor ? encryptor->DecryptData(bytes) : std::nullopt;
                  read.Set("key", plain ? base::Value(*plain) : base::Value());
                  if (self) self->Reply(id, true, base::Value(std::move(read)));
                }, self, id, std::move(read), *bytes));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    // The Settings import command's source and the released app's state, for a
    // test launch (profile_import.inc FindImportSource).
    if (quiet_method == "setImportSource" && quiet_args.size() == 1) {
      if (quiet_args[0].is_string()) TestImportSource() = base::FilePath::FromUTF8Unsafe(quiet_args[0].GetString());
      else TestImportSource().reset();
      Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "setImportSyncStagingFails" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      ImportSyncStagingFailsForTest() = quiet_args[0].GetBool(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "setImportElectronRunning" && quiet_args.size() == 1 && quiet_args[0].is_bool()) {
      TestImportElectronRunning() = quiet_args[0].GetBool(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "profileImportPins" && quiet_args.empty()) {
      Reply(id, true, base::Value(GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile()
          ->GetPrefs()->GetList(kStartPagePinsPref).Clone())); return;
    }
    if (quiet_method == "profileImportHistoryCount" && quiet_args.empty()) {
      auto* history = HistoryServiceFactory::GetForProfile(
          GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile(), ServiceAccessType::EXPLICIT_ACCESS);
      if (!history) { reject("History unavailable."); return; }
      history->GetHistoryCount(base::Time(), base::Time::Max(), history::VisitQuery404sPolicy::kExclude404s,
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, history::HistoryCountResult result) {
            if (self) self->Reply(id, true, base::Value(result.success ? result.count : -1));
          }, weak_factory_.GetWeakPtr(), id), &tracker_);
      return;
    }
    if (quiet_method == "profileImportSpace" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile();
      const auto* items = profile->GetPrefs()->GetDict(kSpacesMetaPref).FindDict("items");
      const auto* meta = items ? items->FindDict(quiet_args[0].GetString()) : nullptr;
      base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
          base::BindOnce([](base::FilePath path, std::string space) {
            std::string text;
            auto store = base::ReadFileToString(path, &text) ? base::JSONReader::ReadDict(text, base::JSON_PARSE_RFC) : std::nullopt;
            const auto* items = store ? store->FindDict("items") : nullptr;
            const auto* record = items ? items->FindDict(space) : nullptr;
            return record ? record->Clone() : base::DictValue();
          }, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), quiet_args[0].GetString()),
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::DictValue meta, base::DictValue record) {
            record.Merge(std::move(meta));
            if (self) self->Reply(id, true, base::Value(std::move(record)));
          }, weak_factory_.GetWeakPtr(), id, meta ? meta->Clone() : base::DictValue()));
      return;
    }
#if BUILDFLAG(IS_LINUX)
    // Read-only coordinates for real X11 input. The native menu's bounds
    // independently confirm where the menu actually opened.
    if (quiet_method == "linuxFrameGeometry" && quiet_args.empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      if (!owner->view || !BrowserViewFor(owner)) { reject("Island unavailable"); return; }
      const auto rect = [](const views::View* view) {
        const auto b = view->GetBoundsInScreen();
        return base::DictValue().Set("x", b.x()).Set("y", b.y())
            .Set("width", b.width()).Set("height", b.height());
      };
      auto geometry = base::DictValue().Set("strip", rect(owner->view))
          .Set("client", rect(BrowserViewFor(owner)));
      if (owner->main_menu && owner->main_menu->IsShowing()) {
        auto* submenu = owner->main_menu->root_menu_item()->GetSubmenu();
        if (submenu && submenu->IsDrawn()) geometry.Set("menu", rect(submenu));
      }
      Reply(id, true, base::Value(std::move(geometry)));
      return;
    }
#endif
    // What the OS window has outside its client area, in DIPs. Windows keeps
    // invisible resize borders there, which a window's reported bounds
    // include; the Island's content fills the client area inside them.
    if (quiet_method == "windowFrameInsets" && quiet_args.empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* widget = views::Widget::GetWidgetForNativeWindow(owner->browser->GetWindow()->GetNativeWindow());
#if BUILDFLAG(IS_LINUX)
      // DesktopWindowTreeHostPlatform returns the whole platform window for
      // GetClientAreaBoundsInScreen(). FrameView lays out the BrowserView
      // inside that window. Compare them in widget DIPs on both Ozone backends.
      // A restore can report normal before Views lays out the restored frame.
      widget->LayoutRootViewIfNecessary();
      const auto* client_view = widget->client_view();
      const gfx::Rect window = widget->GetRootView()->GetLocalBounds();
      const gfx::Rect client = client_view->ConvertRectToWidget(client_view->GetLocalBounds());
#else
      const gfx::Rect window = widget->GetWindowBoundsInScreen();
      const gfx::Rect client = widget->GetClientAreaBoundsInScreen();
#endif
      Reply(id, true, base::Value(base::DictValue()
          .Set("left", client.x() - window.x()).Set("top", client.y() - window.y())
          .Set("right", window.right() - client.right()).Set("bottom", window.bottom() - client.bottom())));
      return;
    }
    if (quiet_method == "windowButtonPosition" && quiet_args.empty()) {
#if BUILDFLAG(IS_MAC)
      auto* owner = GetOwner(web_ui()->GetWebContents());
      const gfx::Point at = blanc::WindowButtonPosition(owner->browser->GetWindow()->GetNativeWindow());
      Reply(id, true, base::Value(base::DictValue().Set("x", at.x()).Set("y", at.y())));
#else
      Reply(id, true, base::Value());
#endif
      return;
    }
    if (quiet_method == "profileInfo" && quiet_args.empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* profile = owner->browser->GetProfile()->GetOriginalProfile();
      auto* entry = g_browser_process->profile_manager()->GetProfileAttributesStorage()
          .GetProfileAttributesWithPath(profile->GetPath());
      Reply(id, true, base::Value(base::DictValue()
          .Set("directory", profile->GetPath().BaseName().AsUTF8Unsafe())
          .Set("name", entry ? base::UTF16ToUTF8(entry->GetLocalProfileName()) : std::string()))); return;
    }
    // Spaces across profiles: the Local State mirror and the regular profiles
    // loaded now, so a check can tell a listed profile from a loaded one.
    if (quiet_method == "spacesMirrorProbe" && quiet_args.empty()) {
      base::ListValue loaded;
      for (auto* profile : g_browser_process->profile_manager()->GetLoadedProfiles())
        if (profile->IsRegularProfile()) loaded.Append(profile->GetPath().BaseName().AsUTF8Unsafe());
      Reply(id, true, base::Value(base::DictValue()
          .Set("mirror", g_browser_process->local_state()->GetDict(kSpacesMirrorPref).Clone())
          .Set("loaded", std::move(loaded)))); return;
    }
    // Marks a profile's directory for deletion (or cancels it) the way
    // Chromium does before removing it, without removing it.
    // F41-91: Chromium's own deletion of a test profile, as the picker's
    // Remove does. It can't be undone, so the check uses a throwaway profile.
    if (quiet_method == "profileDeleteTest" && quiet_args.size() == 1 && quiet_args[0].is_string() &&
        quiet_args[0].GetString() != "Default") {
      ProfileAttributesEntry* found = nullptr;
      for (auto* entry : g_browser_process->profile_manager()->GetProfileAttributesStorage().GetAllProfilesAttributes())
        if (entry->GetPath().BaseName().AsUTF8Unsafe() == quiet_args[0].GetString()) found = entry;
      if (!found) { reject("Unknown profile directory"); return; }
      g_browser_process->profile_manager()->GetDeleteProfileHelper().MaybeScheduleProfileForDeletion(
          found->GetPath(), base::DoNothing(), ProfileMetrics::DELETE_PROFILE_SETTINGS);
      NotifySpacesMenus(nullptr);
      Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "contextSpaceLink" && quiet_args.size() == 4 && quiet_args[0].is_int() && quiet_args[1].is_string() && quiet_args[2].is_string() && quiet_args[3].is_string()) {
      auto* owner = GetOwner(web_ui()->GetWebContents()); auto* model = owner->browser->GetTabStripModel();
      content::WebContents* source = nullptr;
      for (int i = 0; i < model->count(); ++i)
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == quiet_args[0].GetInt()) source = model->GetWebContentsAt(i);
      if (!source) { reject("Unknown source tab"); return; }
      const GURL url(quiet_args[1].GetString()); const auto destination = quiet_args[3].GetString();
      const auto choices = LinkSpaceTargets(source, source->GetPrimaryMainFrame(), url);
      const auto choice = std::ranges::find(choices, destination, &std::pair<std::string, std::u16string>::first);
      if (choice == choices.end()) { reject("Space link menu item unavailable"); return; }
      auto* delegate = ContextMenuDelegate::FromWebContents(source);
      if (!delegate) { reject("Native context menu unavailable"); return; }
      content::ContextMenuParams params; params.page_url = source->GetLastCommittedURL();
      params.link_url = params.unfiltered_link_url = url; params.link_text = base::UTF8ToUTF16(quiet_args[2].GetString());
      test_link_menu_ = delegate->BuildMenu(*source->GetPrimaryMainFrame(), params);
      const int command = kLinkSpaceFirstCommand + std::distance(choices.begin(), choice);
      const auto menu_index = test_link_menu_->menu_model().GetIndexOfCommandId(kLinkSpaceMenuCommand);
      auto* submenu = menu_index ? test_link_menu_->menu_model().GetSubmenuModelAt(*menu_index) : nullptr;
      std::optional<size_t> item;
      if (submenu) for (size_t i = 0; i < submenu->GetItemCount(); ++i)
        if (submenu->GetCommandIdAt(i) == command) item = i;
      if (!item || !submenu->IsEnabledAt(*item)) { reject("Native Space submenu is missing"); return; }
      test_link_menu_->ExecuteCommand(command, 0); test_link_menu_.reset();
      Reply(id, true, base::Value(owner->space_link_token)); return;
    }
    if (quiet_method == "contextLinkMenu" && quiet_args.size() == 2 && quiet_args[0].is_int() && quiet_args[1].is_string()) {
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      auto* tab = model->GetActiveWebContents();
      const GURL url(quiet_args[1].GetString());
      if (!tab || sessions::SessionTabHelper::IdForTab(tab).id() != quiet_args[0].GetInt() ||
          !url.SchemeIsHTTPOrHTTPS()) { reject("Invalid context-link fixture."); return; }
      auto* delegate = ContextMenuDelegate::FromWebContents(tab);
      if (!delegate) { reject("No native menu delegate."); return; }
      content::ContextMenuParams params;
      params.page_url = tab->GetLastCommittedURL(); params.link_url = url; params.unfiltered_link_url = url;
      test_link_menu_ = delegate->BuildMenu(*tab->GetPrimaryMainFrame(), params);
      const auto index = test_link_menu_->menu_model().GetIndexOfCommandId(IDC_CONTENT_CONTEXT_OPENLINKNEWTAB);
      Reply(id, true, base::Value(index && test_link_menu_->menu_model().IsEnabledAt(*index))); return;
    }
    if (quiet_method == "contextLinkOpen" && quiet_args.empty()) {
      const auto index = test_link_menu_ ? test_link_menu_->menu_model().GetIndexOfCommandId(IDC_CONTENT_CONTEXT_OPENLINKNEWTAB) : std::nullopt;
      if (!index || !test_link_menu_->menu_model().IsEnabledAt(*index)) {
        reject("Native background-link item unavailable."); return;
      }
      test_link_menu_->ExecuteCommand(IDC_CONTENT_CONTEXT_OPENLINKNEWTAB, 0);
      test_link_menu_.reset(); Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "quietThreshold" && quiet_args.size() == 1 && quiet_args[0].is_int() &&
        quiet_args[0].GetInt() >= 0) {
      test_quiet_delay_ = quiet_args[0].GetInt();
      Reply(id, true, base::Value(true)); return;
    }
    if (quiet_method == "quietSweep" && quiet_args.empty()) {
      if (auto_running_ || !AutoAvailable()) {
        test_quiet_delay_.reset(); reject("Quiet sweep unavailable."); return;
      }
      AutoTick();
      WaitForTestQuietSweep(id); return;
    }
    if (quiet_method == "createQuietTab" && quiet_args.size() == 2 &&
        quiet_args[0].is_string() && quiet_args[1].is_string()) {
      const GURL url(quiet_args[0].GetString());
      if (!url.SchemeIsHTTPOrHTTPS()) { reject("Restore fixture requires HTTP(S)."); return; }
      auto* browser = GetOwner(web_ui()->GetWebContents())->browser.get();
      sessions::tab_restore::Tab saved;
      sessions::SerializedNavigationEntry navigation;
      navigation.set_index(0);
      navigation.set_virtual_url(url);
      navigation.set_title(base::UTF8ToUTF16(quiet_args[1].GetString()));
      saved.navigations.push_back(std::move(navigation));
      saved.current_navigation_index = 0;
      auto* live = BrowserLiveTabContext::From(browser)->AddRestoredTab(
          saved, browser->GetTabStripModel()->count(), false, false, sessions::tab_restore::TAB);
      if (!live) { reject("Native lazy restore failed."); return; }
      Reply(id, true, base::Value(live->GetSessionID().id())); return;
    }
    if ((quiet_method == "quietNavigation" || quiet_method == "quietSleepState" ||
         quiet_method == "quietHistoryIndex") && !quiet_args.empty() && quiet_args[0].is_int()) {
      auto* model = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel();
      content::WebContents* tab = nullptr;
      for (int i = 0; i < model->count(); ++i)
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == quiet_args[0].GetInt())
          tab = model->GetWebContentsAt(i);
      if (!tab) { reject("Unknown quiet tab."); return; }
      auto& controller = tab->GetController();
      if (quiet_method == "quietHistoryIndex" && quiet_args.size() == 2 && quiet_args[1].is_int()) {
        const int index = quiet_args[1].GetInt();
        if (index < 0 || index >= controller.GetEntryCount()) { reject("Invalid history index."); return; }
        controller.GoToIndex(index);
        controller.LoadIfNecessary();
        Reply(id, true, base::Value(true)); return;
      }
      const bool live = tab->GetPrimaryMainFrame()->IsRenderFrameLive();
      if (quiet_method == "quietSleepState") {
        auto* lifecycle = resource_coordinator::TabLifecycleUnitExternal::FromWebContents(tab);
        const bool asleep = (lifecycle && lifecycle->GetTabState() == ::mojom::LifecycleUnitState::DISCARDED) ||
            (!live && controller.NeedsReload());
        Reply(id, true, base::Value(base::DictValue().Set("asleep", asleep)
            .Set("hasSnapshot", asleep && controller.GetEntryCount() > 0)
            .Set("entryCount", controller.GetEntryCount())
            .Set("droppedPageState", blanc::quiet::MediaHistory::Get(tab)->dropped_page_state())
            .Set("rendererPid", live ? static_cast<int>(tab->GetPrimaryMainFrame()->GetProcess()->GetProcess().Pid()) : 0)));
      } else if (quiet_method == "quietNavigation") {
        base::ListValue entries;
        for (int i = 0; i < controller.GetEntryCount(); ++i) {
          auto* entry = controller.GetEntryAtIndex(i);
          entries.Append(base::DictValue().Set("url", entry->GetVirtualURL().spec())
              .Set("title", base::UTF16ToUTF8(entry->GetTitle())));
        }
        Reply(id, true, base::Value(base::DictValue().Set("entries", std::move(entries))
            .Set("activeIndex", controller.GetCurrentEntryIndex())));
      } else { reject("Invalid quiet operation arguments."); }
      return;
    }
    // Read-only: typed hand-offs the navigation group recorded instead of
    // launching (navigation.h).
    if (quiet_method == "downloadOpenState" && quiet_args.size() == 1 && quiet_args[0].is_string()) {
      auto* profile = GetOwner(web_ui()->GetWebContents())->browser->GetProfile();
      auto* item = utility_sheet::FindDownload(profile, quiet_args[0].GetString());
      if (!item) { reject("Unknown download."); return; }
      Reply(id, true, base::Value(base::DictValue().Set("opened", item->GetOpened())
          .Set("path", item->GetTargetFilePath().AsUTF8Unsafe()))); return;
    }
    if (message[1].GetString() == "handoffs") {
      base::ListValue list;
      for (const auto& [url, prompt] : blanc::browser_api::TestHandoffs())
        list.Append(base::DictValue().Set("url", url).Set("prompt", prompt));
      Reply(id, true, base::Value(std::move(list)));
      return;
    }
    // Arms one failure for a Move to Space step (shipping's arm-move-fault).
    if (message[1].GetString() == "spaceMoveFault" && message[2].GetList().size() == 2 &&
        message[2].GetList()[0].is_string() && message[2].GetList()[1].is_string()) {
      const auto& step = message[2].GetList()[0].GetString();
      const bool known = step == "write" || step == "transfer" || step == "rewrite" || step == "transfer-pane" || step == "session-commit";
      if (known) SpaceMoveFaults()[step] = message[2].GetList()[1].GetString();
      Reply(id, true, base::Value(known));
      return;
    }
    // A Space's saved addresses, or null with no record (shipping's saved-urls).
    if ((quiet_method == "spaceSavedUrls" || quiet_method == "spaceSavedGroups") && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      auto* profile = Profile::FromWebUI(web_ui())->GetOriginalProfile();
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              "spaceRecord", message[2].GetList()[0].GetString(), base::DictValue()),
          base::BindOnce([](base::WeakPtr<Handler> handler, std::string id, bool groups_requested, base::DictValue result) {
            if (!handler) return;
            const auto* record = result.FindDict("record");
            if (!record) { handler->Reply(id, true, base::Value()); return; }
            base::ListValue urls;
            for (const auto& tab : *record->FindList("tabs")) urls.Append(*tab.GetDict().FindString("url"));
            if (!groups_requested) { handler->Reply(id, true, base::Value(std::move(urls))); return; }
            base::ListValue groups, group_ids;
            const auto* saved = record->FindList("groups");
            for (size_t i = 0; i < saved->size(); ++i) {
              const auto& g = (*saved)[i].GetDict();
              groups.Append(base::DictValue().Set("id", static_cast<int>(i)).Set("name", *g.FindString("name"))
                  .Set("color", GroupColor(static_cast<tab_groups::TabGroupColorId>(*g.FindInt("color")))));
            }
            for (const auto& tab : *record->FindList("tabs")) group_ids.Append(*tab.GetDict().FindInt("group"));
            handler->Reply(id, true, base::Value(base::DictValue().Set("urls", std::move(urls))
                .Set("groups", std::move(groups)).Set("groupIds", std::move(group_ids))));
          }, weak_factory_.GetWeakPtr(), id, quiet_method == "spaceSavedGroups"));
      return;
    }
    // Chromium's native post-crash "Restore pages?" bubble (owner, 2026-11-07:
    // the fork keeps this prompt rather than restoring silently or porting
    // shipping's card). Read-only state, a real button press (the same
    // ClickButton recipe chrome/browser/sessions/exit_type_service_browsertest.cc
    // uses: reset the input-protection timestamp, then a synthetic press and
    // release), or closing it (the ignore/dismiss path).
    if (message[1].GetString() == "crashBubble" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      const auto& action = message[2].GetList()[0].GetString();
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* profile = owner ? owner->browser->GetProfile() : Profile::FromWebUI(web_ui());
      auto* exit_type = ExitTypeService::GetInstanceForProfile(profile);
      auto* delegate = SessionCrashedBubbleView::GetInstanceForTest();
      auto* view = owner ? BrowserView::GetBrowserViewForBrowser(owner->browser) : nullptr;
      const bool shown = delegate && delegate->GetWidget();
      const bool visible = shown && delegate->GetWidget()->IsVisible();
      const bool anchored_here = shown && view && delegate->anchor_widget() == view->GetWidget();
      if (action == "state") {
        base::DictValue result;
        result.Set("shown", shown); result.Set("visible", visible); result.Set("anchoredHere", anchored_here);
        if (shown) {
          result.Set("title", base::UTF16ToUTF8(delegate->GetWindowTitle()));
          result.Set("inWindow", view && view->GetWidget()->GetWindowBoundsInScreen().Contains(
              delegate->GetWidget()->GetWindowBoundsInScreen()));
          if (auto* ok = delegate->GetOkButton()) result.Set("okLabel", base::UTF16ToUTF8(ok->GetText()));
          if (auto* cancel = delegate->GetCancelButton()) result.Set("cancelLabel", base::UTF16ToUTF8(cancel->GetText()));
        }
        result.Set("restoring", SessionRestore::IsRestoring(profile));
        result.Set("awaitingAck", !!(exit_type && exit_type->waiting_for_user_to_ack_crash()));
        result.Set("lastExitCrashed", ExitTypeService::GetLastSessionExitType(profile) == ExitType::kCrashed);
        Reply(id, true, base::Value(std::move(result)));
        return;
      }
      if (action == "restore" || action == "openStartupPages") {
        if (!visible || !anchored_here) { Reply(id, true, base::Value(base::DictValue().Set("pressed", false))); return; }
        auto* button = action == "restore" ? delegate->GetOkButton() : delegate->GetCancelButton();
        if (!button) { Reply(id, true, base::Value(base::DictValue().Set("pressed", false))); return; }
        delegate->ResetViewShownTimeStampForTesting();
        const gfx::Point center(button->width() / 2, button->height() / 2);
        const ui::MouseEvent event(ui::EventType::kMousePressed, center, center,
            ui::EventTimeForNow(), ui::EF_LEFT_MOUSE_BUTTON, ui::EF_LEFT_MOUSE_BUTTON);
        button->OnMousePressed(event);
        button->OnMouseReleased(event);
        Reply(id, true, base::Value(base::DictValue().Set("pressed", true)));
        return;
      }
      if (action == "close") {
        const bool had = shown;
        if (shown) delegate->GetWidget()->Close();
        Reply(id, true, base::Value(base::DictValue().Set("closed", had)));
        return;
      }
      Reply(id, false, base::Value("Unknown crashBubble action."));
      return;
    }
    // Lands the profile's pending pref writes (the crash exit-type mark among
    // them) on disk now, instead of waiting for the usual ~10s delayed writer
    // (base::ImportantFileWriter::kDefaultCommitInterval). Needed before a
    // test SIGKILLs the process: otherwise an early kill can leave the crash
    // mark unwritten, and the next launch looks like a clean exit.
    if (message[1].GetString() == "flushExitType" && message[2].GetList().empty()) {
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->CommitPendingWrite(
          base::BindOnce([](base::WeakPtr<Handler> handler, std::string id) {
            if (handler) handler->Reply(id, true, base::Value(true));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    // How many downloads this profile has started.
    if (message[1].GetString() == "downloadCount" && message[2].GetList().empty()) {
      content::DownloadManager::DownloadVector items;
      Profile::FromWebUI(web_ui())->GetDownloadManager()->GetAllDownloads(&items);
      Reply(id, true, base::Value(static_cast<int>(items.size())));
      return;
    }
    // HTTP auth challenges Blanc refused (http_auth.h, F20), or forgets them.
    if (message[1].GetString() == "authChallenges" && message[2].GetList().empty()) {
      base::ListValue list;
      for (const auto& c : blanc::browser_api::TestAuthChallenges())
        list.Append(base::DictValue().Set("url", c.url).Set("navigation", c.navigation)
            .Set("proxy", c.proxy).Set("scheme", c.scheme).Set("realm", c.realm));
      Reply(id, true, base::Value(std::move(list)));
      return;
    }
    if (message[1].GetString() == "resetAuthChallenges" && message[2].GetList().empty()) {
      blanc::browser_api::TestAuthChallenges().clear();
      Reply(id, true, base::Value(true));
      return;
    }
    // Read-only: each tab's inherited sandbox (N4), its document's current
    // sandbox, and whether Duplicate is offered.
    if (message[1].GetString() == "inheritedSandbox" && message[2].GetList().empty()) {
      base::ListValue list;
      GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
        auto* tabs = browser->GetTabStripModel();
        for (int i = 0; i < tabs->count(); ++i) {
          auto* tab = tabs->GetWebContentsAt(i);
          list.Append(base::DictValue()
              .Set("id", sessions::SessionTabHelper::IdForTab(tab).id())
              .Set("url", tab->GetVisibleURL().spec())
              .Set("flags", static_cast<int>(InheritedSandboxFlags(tab)))
              .Set("documentFlags", static_cast<int>(ActiveSandboxFlags(tab->GetPrimaryMainFrame())))
              .Set("canDuplicate", chrome::CanDuplicateTabAt(browser, i)));
        }
        return true;
      });
      Reply(id, true, base::Value(std::move(list)));
      return;
    }
    // F19: the address menu's items and actions, through the same builder
    // and executor the native menu runs (a native menu can't be driven by
    // CDP), with Blink's flags for a focused, filled input, as shipping's
    // hook. The field's cleaning comes from shipping's clean-link.js.
    if (message[1].GetString() == "addressMenuWired" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(web_ui()->GetWebContents()->GetDelegate() == GetIslandDelegate()));
      return;
    }
    if ((message[1].GetString() == "addressMenu" && message[2].GetList().size() == 1 &&
         message[2].GetList()[0].is_string()) ||
        (message[1].GetString() == "runAddressMenuItem" && message[2].GetList().size() == 2 &&
         message[2].GetList()[0].is_string() && message[2].GetList()[1].is_string())) {
      const bool run = message[1].GetString() == "runAddressMenuItem";
      const auto& list = message[2].GetList();
      const std::string item = run ? list[0].GetString() : std::string();
      std::string field;
      base::JSONWriter::Write(list[run ? 1 : 0], &field);
      auto* host = web_ui()->GetWebContents();
      host->GetPrimaryMainFrame()->ExecuteJavaScript(
          u"({value: " + base::UTF8ToUTF16(field) + u", clean: window.BlancCleanLink?.cleanLink(" +
              base::UTF8ToUTF16(field) + u") ?? null})",
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, bool run, std::string item,
                            base::Value read) {
            if (!self) return;
            auto* host = self->web_ui()->GetWebContents();
            const auto cleaned = CleanedFromRead(read);
            if (run) {
              RunAddressMenuCommand(host, item, cleaned);
              self->Reply(id, true, base::Value(true));
              return;
            }
            ReadClipboardText(base::BindOnce([](base::WeakPtr<Handler> self, std::string id,
                                                bool clean, std::u16string clipboard) {
              if (!self) return;
              using F = blink::ContextMenuDataEditFlags;
              const int all = F::kCanUndo | F::kCanRedo | F::kCanCut | F::kCanCopy |
                              F::kCanPaste | F::kCanDelete | F::kCanSelectAll;
              base::ListValue items;
              for (const auto& entry : AddressMenuItems(all, clipboard, clean)) {
                if (entry.id.empty()) items.Append(base::DictValue().Set("type", "separator"));
                else items.Append(base::DictValue().Set("id", entry.id).Set("label", entry.label)
                                      .Set("enabled", entry.enabled));
              }
              self->Reply(id, true, base::Value(std::move(items)));
            }, self, std::move(id), cleaned.has_value()));
          }, weak_factory_.GetWeakPtr(), id, run, item));
      return;
    }
    // The in-memory clipboard Blanc's own actions use under --blanc-test.
    if (message[1].GetString() == "setTestClipboard" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      TestClipboard() = base::UTF8ToUTF16(message[2].GetList()[0].GetString());
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "setInviteMailApp" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      InviteMailAppForTest() = message[2].GetList()[0].GetBool();
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "inviteHandoffs" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(InviteHandoffsForTest().Clone()));
      return;
    }
    if (message[1].GetString() == "testClipboard" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(TestClipboard()));
      return;
    }
    // Read-only: the settings sheet's native view (S1.7), in window coordinates.
    if (message[1].GetString() == "settingsSheetState" && message[2].GetList().empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* view = SettingsSheetView(owner);
      base::DictValue state;
      state.Set("attached", !!view);
      if (view) {
        const gfx::Rect b = view->bounds();
        state.Set("visible", view->GetVisible());
        state.Set("url", view->GetWebContents()->GetVisibleURL().spec());
        state.Set("focused", view->HasFocus());
        state.Set("above", view->parent() == IslandHolder(owner) &&
            view->parent()->GetIndexOf(view) > view->parent()->GetIndexOf(owner->view.get()));
        state.Set("bounds", base::DictValue().Set("x", b.x()).Set("y", b.y()).Set("width", b.width()).Set("height", b.height()));
      }
      Reply(id, true, base::Value(std::move(state)));
      return;
    }
    // Read-only: N8's effective settings, Chromium's own preferences.
    if (message[1].GetString() == "networkPrivacy" && message[2].GetList().empty()) {
      auto config = SystemNetworkContextManager::GetStubResolverConfigReader()
          ->GetSecureDnsConfiguration(false);
      Reply(id, true, base::Value(base::DictValue()
          .Set("webrtcPolicy", GetOwner(web_ui()->GetWebContents())->browser->GetProfile()
              ->GetPrefs()->GetString(prefs::kWebRTCIPHandlingPolicy))
          // V15: the Call audio target the active tab's renderers get.
          .Set("callAudioTargetMs", [&] {
            auto* tab = GetOwner(web_ui()->GetWebContents())->browser->GetTabStripModel()->GetActiveWebContents();
            return tab ? tab->GetMutableRendererPrefs()->blanc_webrtc_audio_jitter_buffer_target_ms : -2;
          }())
          .Set("secureDnsMode", SecureDnsConfig::ModeToString(config.mode()))
          .Set("secureDnsServers", config.doh_servers().ToString())));
      return;
    }
    // Read-only: external launches Blanc's rule recorded instead of passing
    // to Chromium's handler (page_handoff.h).
    if (message[1].GetString() == "externalLaunches") {
      base::ListValue list;
      for (const auto& [url, decision] : blanc::browser_api::TestExternalLaunches())
        list.Append(base::DictValue().Set("url", url).Set("decision", decision));
      Reply(id, true, base::Value(std::move(list)));
      return;
    }
#if BUILDFLAG(IS_MAC)
    // The private-browsing menu items (patch 0013): their titles, and the
    // Dock's item clicked as a person would.
    if (message[1].GetString() == "privateMenuItems" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(base::DictValue()
          .Set("file", base::UTF16ToUTF8(blanc::MainMenuItemTitle(IDC_FILE_MENU, IDC_NEW_INCOGNITO_WINDOW)))
          .Set("dock", base::UTF16ToUTF8(blanc::DockMenuItemTitle(IDC_NEW_INCOGNITO_WINDOW)))));
      return;
    }
    if (message[1].GetString() == "clickDockPrivateWindow" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(blanc::ClickDockMenuItem(IDC_NEW_INCOGNITO_WINDOW)));
      return;
    }
    // The application menu (patch 0075 names it; patch 0076 sends About to
    // the Settings sheet).
    if (message[1].GetString() == "appMenuItems" && message[2].GetList().empty()) {
      base::ListValue titles;
      for (const auto& title : blanc::AppMenuItemTitles()) titles.Append(base::UTF16ToUTF8(title));
      Reply(id, true, base::Value(std::move(titles)));
      return;
    }
    // N18: the Dock menu as it would open now, the Dock tile's badge, and the app menu's Check for Updates… clicked.
    if (message[1].GetString() == "dockMenu" && message[2].GetList().empty()) {
      base::ListValue titles;
      for (const auto& title : blanc::DockMenuItemTitles()) titles.Append(base::UTF16ToUTF8(title));
      Reply(id, true, base::Value(base::DictValue().Set("titles", std::move(titles))
          .Set("badge", base::UTF16ToUTF8(blanc::DockBadge()))));
      return;
    }
    if (message[1].GetString() == "clickAppMenuCheckForUpdates" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(blanc::ClickAppMenuItem(65042)));
      return;
    }
    if (message[1].GetString() == "clickAppMenuAbout" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(blanc::ClickAppMenuAbout()));
      return;
    }
    // Help → Keyboard Shortcuts: the Help menu top to bottom (blanc::
    // HelpMenuItemTitles), and its Show All Shortcuts… chosen as a click would.
    if (message[1].GetString() == "helpMenuItems" && message[2].GetList().empty()) {
      base::ListValue titles;
      for (const auto& title : blanc::HelpMenuItemTitles()) titles.Append(base::UTF16ToUTF8(title));
      Reply(id, true, base::Value(std::move(titles)));
      return;
    }
    if (message[1].GetString() == "clickShowAllShortcuts" && message[2].GetList().empty()) {
      Reply(id, true, base::Value(blanc::ClickShowAllShortcuts()));
      return;
    }
#endif
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
    // The Island's app menu (patch 0146): its top-level labels, and its
    // Keyboard Shortcuts submenu's rows with their keys; with true, Show All
    // Shortcuts… chosen as a click would.
    if (message[1].GetString() == "islandMenuShortcuts" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* browser = owner ? owner->browser.get() : nullptr;
      auto* browser_view = browser ? BrowserView::GetBrowserViewForBrowser(browser) : nullptr;
      if (!browser_view || !browser_view->toolbar()) { Reply(id, false, base::Value()); return; }
      auto* toolbar = browser_view->toolbar();
      AppMenuModel app_menu(toolbar, browser, toolbar->app_menu_icon_controller(),
                            AppMenuModel::GetAlertItemForRunningTutorial(browser));
      app_menu.Init();
      base::ListValue top, rows;
      for (size_t i = 0; i < app_menu.GetItemCount(); ++i)
        top.Append(app_menu.GetTypeAt(i) == ui::MenuModel::TYPE_SEPARATOR ? "-" : base::UTF16ToUTF8(app_menu.GetLabelAt(i)));
      const auto index = app_menu.GetIndexOfCommandId(kShortcutsMenuCommand);
      ui::MenuModel* shortcuts = index ? app_menu.GetSubmenuModelAt(*index) : nullptr;
      if (shortcuts) {
        for (size_t i = 0; i < shortcuts->GetItemCount(); ++i) {
          if (shortcuts->GetTypeAt(i) == ui::MenuModel::TYPE_SEPARATOR) { rows.Append("-"); continue; }
          ui::Accelerator accelerator;
          std::string row = base::UTF16ToUTF8(shortcuts->GetLabelAt(i));
          if (shortcuts->GetAcceleratorAt(i, &accelerator))
            row += " [" + base::UTF16ToUTF8(accelerator.GetShortcutText()) + "]";
          if (!shortcuts->IsEnabledAt(i)) row += " (disabled)";
          rows.Append(row);
        }
        if (message[2].GetList()[0].GetBool()) shortcuts->ActivatedAt(shortcuts->GetItemCount() - 1);
      }
      Reply(id, true, base::Value(base::DictValue().Set("top", std::move(top)).Set("shortcuts", std::move(rows))));
      return;
    }
#endif
    if (message[1].GetString() == "setMouseGestures") {
      const auto& args = message[2].GetList();
      auto* profile = Profile::FromWebUI(web_ui());
      auto before = GestureSettings(profile);
      if (args.size() < 1 || args.size() > 2 || !args[0].is_bool() || (args.size() == 2 && !args[1].is_dict())) {Reply(id, false, base::Value());return;}
      auto next = before.Clone();next.Set("enabled", args[0].GetBool());
      if (args.size() == 2) next.Set("mapping", args[1].GetDict().Clone());
      const bool ok = SaveGestureSettings(profile, next);Reply(id, ok, base::Value(std::move(before)));return;
    }
#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
    // F59: one key of a Ctrl+Tab gesture, posted to this app's own event
    // queue for this window, so the real key path runs (the Select Next Tab
    // command and the Control-release watcher). Nothing leaves the process.
    // Blanc's key layer (blanc_shortcuts.h): the running platform's key for
    // a shortcut id, posted to this window as the OS would deliver it.
    if (message[1].GetString() == "postShortcutKey" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      auto* window = GetOwner(web_ui()->GetWebContents())->browser->GetWindow();
      Reply(id, true, base::Value(blanc::PostShortcutKeyForTesting(
          window->GetNativeWindow(), message[2].GetList()[0].GetString())));
      return;
    }
    if (message[1].GetString() == "postTabSwitchKey" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      auto* window = GetOwner(web_ui()->GetWebContents())->browser->GetWindow();
      Reply(id, true, base::Value(blanc::PostTabSwitchKeyForTesting(
          window->GetNativeWindow(), message[2].GetList()[0].GetString())));
      return;
    }
#endif
    // N20, shipping's queueTabHandoffForTest: a handoff link as the OS would
    // deliver it, with the relay replaced by the test's own stand-in (an
    // http://127.0.0.1 origin only; nothing else is accepted).
    if (message[1].GetString() == "queueTabHandoff" && message[2].GetList().size() == 2 &&
        message[2].GetList()[0].is_string() && message[2].GetList()[1].is_string()) {
      const GURL relay(message[2].GetList()[1].GetString());
      if (!relay.is_valid() || !relay.SchemeIs("http") || relay.GetHost() != "127.0.0.1") {Reply(id, false, base::Value("relay"));return;}
      TabHandoff::Get()->SetRelayForTesting(relay.DeprecatedGetOriginAsURL().spec());
      Reply(id, true, base::Value(OpenExternalLink(GURL(message[2].GetList()[0].GetString()))));
      return;
    }
    // Shipping's setTabSwitchOrder hook: the preference Settings writes.
    if (message[1].GetString() == "setTabSwitchOrder" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      const auto& order = message[2].GetList()[0].GetString();
      if (order != "recent" && order != "list") {Reply(id, false, base::Value());return;}
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->SetString(kTabSwitchOrderPref, order);
      Reply(id, true, base::Value(order));
      return;
    }
    // Shipping's setReuseNewTab hook (#1542): the preference Settings writes.
    // The suite's reset turns it off, as shipping's steps at the fork's pinned
    // reference never had reuse; native-new-tab-reuse.mjs turns it on.
    if (message[1].GetString() == "setReuseNewTab" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->SetBoolean(
          kReuseNewTabPref, message[2].GetList()[0].GetBool());
      Reply(id, true, base::Value(message[2].GetList()[0].GetBool()));
      return;
    }
    // Shipping's setIslandHoverOpen hook: the preference Settings writes.
    if (message[1].GetString() == "setIslandHoverOpen" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->SetBoolean(
          kIslandHoverOpenPref, message[2].GetList()[0].GetBool());
      Reply(id, true, base::Value(message[2].GetList()[0].GetBool()));
      return;
    }
    // Shipping's setIslandAutoHide hook, and the state its auto-hide steps read
    // (getIslandAutoHideState).
    if (message[1].GetString() == "setIslandAutoHide" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->SetBoolean(
          std::string(blanc::island_autohide::kPref), message[2].GetList()[0].GetBool());
      Reply(id, true, base::Value(message[2].GetList()[0].GetBool()));
      return;
    }
    if (message[1].GetString() == "setIslandAutoHideStyle" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string()) {
      const std::string style(blanc::island_autohide::NormalizeStyle(message[2].GetList()[0].GetString()));
      Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()->SetString(
          std::string(blanc::island_autohide::kStylePref), style);
      Reply(id, true, base::Value(style));
      return;
    }
    if (message[1].GetString() == "holdIsland" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      if (owner) HoldIslandForTest(owner, message[2].GetList()[0].GetBool());
      Reply(id, !!owner, base::Value(!!owner));
      return;
    }
    if (message[1].GetString() == "autoHideState") {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      if (!owner) {
        Reply(id, false, base::Value());
        return;
      }
      auto state = AutoHideState(owner);
#if BUILDFLAG(IS_MAC)
      state.Set("extensionPopupHasReturnTab", !!owner->extension_popup_return_tab);
#endif
      auto* browser_view = BrowserViewFor(owner);
      if (auto* extensions = browser_view && browser_view->toolbar()
              ? browser_view->toolbar()->extensions_container_for_testing() : nullptr) {
        state.Set("extensionsVisible", extensions->GetVisible());
        state.Set("extensionsPillY", owner->extensions_pill_y);
        base::ListValue swell;
        swell.Append(owner->extensions_swell_scale);
        swell.Append(owner->extensions_swell_dx);
        swell.Append(owner->extensions_swell_dy);
        state.Set("extensionsSwell", std::move(swell));
      }
      Reply(id, true, base::Value(std::move(state)));
      return;
    }
    // Shipping's testCursorPoint (window content coordinates here; the
    // harness converts) and testCursorSamplingUnavailable.
    if (message[1].GetString() == "setTestCursorPoint" && message[2].GetList().size() == 1) {
      const auto& point = message[2].GetList()[0];
      if (point.is_none()) {
        TestCursorPoint().reset();
      } else if (point.is_dict() && point.GetDict().FindDouble("x") && point.GetDict().FindDouble("y")) {
        TestCursorPoint() = gfx::PointF(*point.GetDict().FindDouble("x"), *point.GetDict().FindDouble("y"));
      } else {
        Reply(id, false, base::Value("Invalid cursor point"));
        return;
      }
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "setCursorSamplingUnavailable" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      TestCursorSamplingUnavailable() = message[2].GetList()[0].GetBool();
      Reply(id, true, base::Value(true));
      return;
    }
    // Whether a window point drags the window (the native caption), for
    // shipping's app-region reads of the strip and its drag band.
    if (message[1].GetString() == "captionAt" && message[2].GetList().size() == 2 &&
        message[2].GetList()[0].is_int() && message[2].GetList()[1].is_int()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* parent = owner ? BrowserViewFor(owner) : nullptr;
      Reply(id, !!parent, base::Value(parent && IsCaption(parent, message[2].GetList()[0].GetInt(),
                                                          message[2].GetList()[1].GetInt())));
      return;
    }
    // Shipping's raw settings write for the interface language, so a stored
    // value Settings would refuse (a language no longer offered) can be set,
    // and the read that checks it is kept.
    if (message[1].GetString() == "setStoredUiLanguage" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_string() && message[2].GetList()[0].GetString().size() <= 32) {
      g_browser_process->local_state()->SetString(std::string(blanc::ui_language::kPref),
                                                  message[2].GetList()[0].GetString());
      g_browser_process->local_state()->CommitPendingWrite();
      Reply(id, true, base::Value());
      return;
    }
    // Read-only: the profile's blocking exceptions, as Settings lists them,
    // without opening Settings (which would close an open surface).
    if (message[1].GetString() == "blockingExceptions") {
      Reply(id, true, base::Value(Profile::FromWebUI(web_ui())->GetOriginalProfile()->GetPrefs()
          ->GetList("blanc.blocking.exceptions").Clone()));
      return;
    }
    if (message[1].GetString() == "setCertificateExceptionCap" &&
        message[2].GetList().size() == 1 && message[2].GetList()[0].is_int()) {
      const int cap = message[2].GetList()[0].GetInt();
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* tab = owner ? owner->browser->GetTabStripModel()->GetActiveWebContents() : nullptr;
      auto* delegate = tab ? StatefulSSLHostStateDelegateFactory::GetForProfile(TabProfile(tab)) : nullptr;
      if (!delegate || cap < 0 || cap > 64) {reject("Invalid certificate bound"); return;}
      delegate->SetCertificateExceptionCapForTesting(cap);
      Reply(id, true, base::Value(true)); return;
    }
    if (message[1].GetString() == "closedHeld") {
      auto* hold = SpaceHold::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile());
      Reply(id, true, base::Value(hold ? hold->ClosedRows() : base::ListValue()));
      return;
    }
    // First run (F36): shipping's acceptance profile finishes it at launch,
    // and a scenario asks for the walkthrough with these choices on screen.
    if (message[1].GetString() == "setFirstRunPending" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      g_first_run_pending_for_test = message[2].GetList()[0].GetBool();
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "windowsContentProtected") {
      int count = 0;
      for (auto* owner : Owner::Live())
#if BUILDFLAG(IS_LINUX)
        // F27 observes the pairing window's outstanding request. X11 has no
        // per-window screenshot protection for the widget to report back.
        if (owner->view->GetWidget() && owner->sync_capture_requested) ++count;
#else
        if (auto* widget = owner->view->GetWidget(); widget && !widget->AreScreenshotsAllowed()) ++count;
#endif
      Reply(id, true, base::Value(count)); return;
    }
    if (message[1].GetString() == "checklistProgress") {
      const auto& args = message[2].GetList();
      if (!args.empty()) {
        if (args.size() < 3 || args.size() > 4 ||
            !std::ranges::all_of(args, [](const auto& v) { return v.is_bool(); })) {
          reject("Invalid checklist progress"); return;
        }
        auto progress = g_browser_process->local_state()->GetDict(kChecklistProgressPref).Clone();
        size_t i = 0;
        for (const char* name : {"sync", "tabs", "space", "iphone"}) {
          if (i < args.size()) progress.Set(name, args[i].GetBool());
          ++i;
        }
        g_browser_process->local_state()->SetDict(kChecklistProgressPref, std::move(progress));
      }
      Reply(id, true, MigrationChecklist(Profile::FromWebUI(web_ui()))); return;
    }
    if (message[1].GetString() == "resetChecklist") {
      g_browser_process->local_state()->SetDict(kChecklistProgressPref, base::DictValue());
      g_browser_process->local_state()->SetBoolean(kChecklistDismissedPref, false);
      g_browser_process->local_state()->SetBoolean(kChecklistDefaultPref, false);
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "firstRunState") {
      auto* profile = Profile::FromWebUI(web_ui());
      Reply(id, true, base::Value(base::DictValue().Set("complete", !FirstRunPending())
          .Set("searchSuggestions", profile->GetOriginalProfile()->GetPrefs()->GetBoolean(prefs::kSearchSuggestEnabled))
          .Set("usagePing", g_browser_process->local_state()->GetBoolean(kUsagePingPref))
          .Set("tabArchive", profile->GetOriginalProfile()->GetPrefs()->GetString(kTabArchivePref))));
      return;
    }
#if BUILDFLAG(IS_MAC)
    if (message[1].GetString() == "privatePasskeySecrets") {
      auto* regular = Profile::FromWebUI(web_ui())->GetOriginalProfile();
      auto* private_profile = regular->GetPrimaryOTRProfile(true);
      const auto regular_config = ChromeWebAuthenticationDelegate::TouchIdAuthenticatorConfigForProfile(regular);
      const auto private_config = ChromeWebAuthenticationDelegate::TouchIdAuthenticatorConfigForProfile(private_profile);
      const auto again = ChromeWebAuthenticationDelegate::TouchIdAuthenticatorConfigForProfile(private_profile);
      Reply(id, true, base::Value(base::DictValue()
          .Set("regular", base::HexEncode(crypto::hash::Sha256(regular_config.metadata_secret)))
          .Set("private", base::HexEncode(crypto::hash::Sha256(private_config.metadata_secret)))
          .Set("stable", again.metadata_secret == private_config.metadata_secret)
          .Set("isolated", regular_config.metadata_secret != private_config.metadata_secret)));
      return;
    }
#endif
    if (message[1].GetString() == "telemetryState") {
      Reply(id, true, base::Value(base::DictValue().Set("installId",
          g_browser_process->local_state()->GetDict(kTelemetryInstallPref).FindString("id") != nullptr)));
      return;
    }
    if (message[1].GetString() == "setUsagePing" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      const bool enabled = message[2].GetList()[0].GetBool();
      PersistUsagePing(enabled, base::BindOnce(
          [](base::WeakPtr<Handler> self, std::string id, bool enabled, bool saved) {
            if (self) self->Reply(id, saved, saved ? base::Value(enabled) : base::Value("Privacy write failed"));
          }, weak_factory_.GetWeakPtr(), id, enabled));
      return;
    }
    if (message[1].GetString() == "storedUiLanguage") {
      Reply(id, true, base::Value(g_browser_process->local_state()->GetString(
          std::string(blanc::ui_language::kPref))));
      return;
    }
    // Inject a stray attach order at the native page ancestor. Both split
    // panes share that ancestor; do not reparent a WebView out of its owner.
    if (message[1].GetString() == "raiseTabView" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_int()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* bv = owner ? BrowserViewFor(owner) : nullptr;
      views::View* parent = owner && owner->view ? BrowserViewFor(owner) : nullptr;
      views::View* page = bv ? bv->multi_contents_view() : nullptr;
      if (!parent || !page) { reject("Window view tree unavailable."); return; }
      auto* model = owner->browser->GetTabStripModel();
      bool found = false;
      for (int i = 0; i < model->count(); ++i)
        found |= sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == message[2].GetList()[0].GetInt();
      if (!found) { reject("Unknown pane."); return; }
      while (page->parent() && page->parent() != parent) page = page->parent();
      parent->ReorderChildView(page, parent->children().size());
      Reply(id, true, base::Value(base::DictValue()
          .Set("paneIndex", static_cast<int>(parent->GetIndexOf(page).value()))
          .Set("pillIndex", IslandStackIndex(parent, owner->view))
          .Set("islandWindow", owner->view->GetWidget() != parent->GetWidget())));
      return;
    }
    // Stacking is independent of visibility: a hidden floating pill stays
    // above the page containers so its next reveal needs no tab switch.
    if (message[1].GetString() == "islandAbovePages" && message[2].GetList().empty()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      auto* browser_view = owner ? BrowserViewFor(owner) : nullptr;
      views::View* parent = owner && owner->view ? BrowserViewFor(owner) : nullptr;
      views::View* page = browser_view ? browser_view->multi_contents_view() : nullptr;
      if (!parent || !page) { reject("Window view tree unavailable."); return; }
      while (page->parent() && page->parent() != parent) page = page->parent();
      const auto page_index = parent->GetIndexOf(page);
      Reply(id, true, base::Value(page_index && static_cast<int>(*page_index) < IslandStackIndex(parent, owner->view)));
      return;
    }
    // Read-only: whether a click at (x, y) in the Island document would reach
    // the Island view, as views' own event targeting decides.
    if (message[1].GetString() == "hitTarget" && message[2].GetList().size() == 2 &&
        message[2].GetList()[0].is_int() && message[2].GetList()[1].is_int()) {
      auto* owner = GetOwner(web_ui()->GetWebContents());
      views::View* parent = owner && owner->view ? BrowserViewFor(owner) : nullptr;
      if (!parent) { reject("The Island view has no parent."); return; }
      gfx::Point point(message[2].GetList()[0].GetInt(), message[2].GetList()[1].GetInt());
      views::View::ConvertPointToScreen(owner->view, &point);
      Reply(id, true, base::Value(IslandTakesClick(parent, owner->view, point) ? "island" : "other"));
      return;
    }
    // Read-only: each tab's DevTools target id, so the harness can tell
    // apart documents that share an address, such as two Start Pages.
    if (message[1].GetString() == "tabTargets") {
      base::DictValue targets;
      // Every window's tabs and the set-aside ones, as ids stay unique.
      for (auto* owner : Owner::Live()) {
        auto note = [&](content::WebContents* contents) {
          targets.Set(base::NumberToString(sessions::SessionTabHelper::IdForTab(contents).id()),
                      content::DevToolsAgentHost::GetOrCreateFor(contents)->GetId());
        };
        auto* model = owner->browser->GetTabStripModel();
        for (int index = 0; index < model->count(); ++index) note(model->GetWebContentsAt(index));
        if (auto* hold = SpaceHold::Get(owner->browser->GetProfile()))
          for (const auto& space : hold->spaces())
            for (const auto& tab : space.tabs)
              if (auto* page = hold->Contents(tab)) note(page);
      }
      Reply(id, true, base::Value(std::move(targets)));
      return;
    }
    // Shipping's setTestSearchSuggestionFixture and the requests it records
    // (search.h): a list of strings stands in for the provider; null clears.
    if (message[1].GetString() == "setSuggestionFixture" && message.size() == 3 &&
        message[2].is_list() && message[2].GetList().size() == 1) {
      const base::Value& value = message[2].GetList()[0];
      auto& fixture = blanc::browser_api::TestSuggestionFixture();
      if (value.is_list()) {
        fixture.emplace();
        for (const auto& item : value.GetList())
          if (item.is_string()) fixture->push_back(item.GetString());
      } else {
        fixture.reset();
      }
      blanc::browser_api::TestSuggestionRequests().clear();
      Reply(id, true, base::Value(true));
      return;
    }
    // Shipping's bang icon server stub and the requests and store it reads
    // (bang_icons.h): {host: "png" | "not-found"}.
    if (message[1].GetString() == "stubBangIconServer" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_dict()) {
      std::map<std::string, std::string> answers;
      for (const auto [host, answer] : message[2].GetList()[0].GetDict())
        if (answer.is_string()) answers[host] = answer.GetString();
      blanc::browser_api::bang_icons::Service::ForProfile(
          GetOwner(web_ui()->GetWebContents())->browser->GetProfile())->SetTestServer(std::move(answers));
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "bangIconRequests" || message[1].GetString() == "bangIconStore") {
      auto* service = blanc::browser_api::bang_icons::Service::ForProfile(
          GetOwner(web_ui()->GetWebContents())->browser->GetProfile());
      base::ListValue list;
      for (const auto& host : message[1].GetString() == "bangIconRequests" ? service->RequestedHosts()
                                                                            : service->StoredHosts())
        list.Append(host);
      Reply(id, true, base::Value(std::move(list)));
      return;
    }
    // Shipping's setBangsEnabled hook: the same preference the Settings
    // switch writes, without opening Settings (which closes the command bar).
    if (message[1].GetString() == "setBangsEnabled" && message[2].GetList().size() == 1 &&
        message[2].GetList()[0].is_bool()) {
      GetOwner(web_ui()->GetWebContents())->browser->GetProfile()->GetOriginalProfile()->GetPrefs()
          ->SetBoolean(blanc::browser_api::bangs::kEnabledPref, message[2].GetList()[0].GetBool());
      Reply(id, true, base::Value(true));
      return;
    }
    if (message[1].GetString() == "suggestionRequests") {
      base::ListValue list;
      for (const auto& r : blanc::browser_api::TestSuggestionRequests())
        list.Append(base::DictValue().Set("engine", r.engine).Set("query", r.query)
            .Set("url", r.url).Set("credentials", r.credentials));
      Reply(id, true, base::Value(std::move(list)));
      return;
    }
    const std::string& method = message[1].GetString();
    // Only existing production policy paths are exposed. Fixture seeds and
    // unsupported shipping hooks must be implemented explicitly, never faked.
    static constexpr std::string_view methods[] = {
        "snapshot", "createTab", "closeTab", "switchTab", "navigate",
        "extensionContextMenu", "setExtensionSiteAccess", "setExtensionPrivate",
        "togglePinned", "reopenClosedTab", "previewPageCommand", "duplicateTab",
        "quietDelay", "quietState", "sessionWindows", "importDebug", "importSources", "importOpenSource", "importProject", "importSelection", "importSuggest", "importApply", "importCancel", "importDiscard", "importArcRead", "importArcApply", "importArcCancel"};
    if (!std::ranges::contains(methods, method)) {
      Reply(id, false, base::Value("Unsupported fork test operation: " + method));
      return;
    }
    base::ListValue forwarded;
    forwarded.Append(id);
    forwarded.Append(method);
    forwarded.Append(message[2].Clone());
    Handle(forwarded);
  }
  void TestSessionWindowsRead(
      std::string id,
      std::vector<std::unique_ptr<sessions::SessionWindow>> windows,
      SessionID,
      sessions::CommandStorageReadStatus status,
      sessions::SessionReplayResult replay_result) {
    if (sessions::IsCommandStorageReadError(status) ||
        replay_result == sessions::SessionReplayResult::kCorruptedCommand) {
      Reply(id, false, base::Value("Could not read persisted session windows."));
      return;
    }
    // F32: label each window by its position in SessionID order, not a
    // DevTools target id -- a relaunch destroys and recreates every
    // WebContents (and with it every target id), but SessionService
    // restores windows in the order they were saved, so the window
    // created/restored first again gets the lowest window_id. SessionID
    // is one monotonic counter shared by windows, tabs and everything
    // else that takes one, so these values aren't sequential by
    // themselves, but their relative order among just the windows here
    // is what's stable across a relaunch. windowOrdinals (below) assigns
    // the same labels to the live windows this read-back is checkpointed
    // from, by the same rule, so a pre-relaunch id captured from either
    // op still identifies the right entry after restore.
    std::vector<SessionID> ordered_ids;
    for (const auto& window : windows) ordered_ids.push_back(window->window_id);
    std::sort(ordered_ids.begin(), ordered_ids.end(),
        [](const SessionID& a, const SessionID& b) { return a.id() < b.id(); });
    auto label_for = [&](const SessionID& wid) -> std::string {
      for (size_t i = 0; i < ordered_ids.size(); ++i) {
        if (ordered_ids[i] == wid)
          return i == 0 ? "primary" : "window-" + base::NumberToString(i + 1);
      }
      return std::string();
    };
    base::ListValue saved_windows;
    for (const auto& window : windows) {
      base::ListValue tabs;
      base::ListValue urls;
      base::ListValue splits;
      size_t next_split_index = 0;
      for (size_t i = 0; i < window->tabs.size(); ++i) {
        const auto& tab = window->tabs[i];
        const auto split = tab->extra_data.find(kPersistentSplitKey);
        if (i >= next_split_index && split != tab->extra_data.end() && i + 1 < window->tabs.size()) {
          const auto& next = window->tabs[i + 1];
          const auto other = next->extra_data.find(kPersistentSplitKey);
          if (other != next->extra_data.end() &&
              ((split->second == "1" && other->second == "2") ||
               (split->second == "2" && other->second == "1"))) {
            next_split_index = i + 2;
            base::ListValue ids;
            ids.Append(base::NumberToString(tab->tab_id.id()));
            ids.Append(base::NumberToString(next->tab_id.id()));
            splits.Append(base::DictValue().Set("tabIds", std::move(ids))
                .Set("focusedIndex", split->second == "2" ? 0 : 1));
          }
        }
        base::DictValue saved_tab;
        const auto home = tab->extra_data.find(kPinnedHomeKey);
        saved_tab.Set("pinnedHomeUrl", home == tab->extra_data.end() ? base::Value() : base::Value(home->second));
        const auto name = tab->extra_data.find(kTabNameKey);
        saved_tab.Set("customTitle", name == tab->extra_data.end()
            ? base::Value() : base::Value(name->second));
        std::string url;
        if (!tab->navigations.empty()) {
          url = tab->navigations[tab->normalized_navigation_index()]
                    .virtual_url().spec();
        }
        saved_tab.Set("id", base::NumberToString(tab->tab_id.id()));
        saved_tab.Set("url", url);
        // Inspect the actual replayed session records, not a URL projection
        // that could hide serialized recovery state. No state bytes cross IPC.
        base::ListValue navigation_state;
        for (const auto& navigation : tab->navigations) {
          navigation_state.Append(base::DictValue()
              .Set("url", navigation.virtual_url().spec())
              .Set("pageStateBytes", static_cast<int>(navigation.encoded_page_state().size())));
        }
        saved_tab.Set("navigations", std::move(navigation_state));
        urls.Append(url);
        tabs.Append(std::move(saved_tab));
      }
      saved_windows.Append(base::DictValue().Set("id", label_for(window->window_id))
          .Set("tabs", std::move(tabs)).Set("urls", std::move(urls))
          .Set("splits", std::move(splits)));
    }
    Reply(id, true, base::Value(
        base::DictValue().Set("windows", std::move(saved_windows))));
  }
  // SyncWithHistory() is a no-op until TopSites has loaded, and even once
  // loaded its query to HistoryBackend is asynchronous; GetMostVisitedURLs
  // can still answer from the pre-seed cache on the first calls after it.
  // Poll (bounded) until the ranked read-back actually contains every
  // seeded host, rather than trusting a single round-trip.
  void SeedBillboardHistorySync(std::string id, history::HistoryService* history,
                                scoped_refptr<history::TopSites> top_sites,
                                std::set<std::string> expected, int attempt) {
    top_sites->SyncWithHistory();
    top_sites->GetMostVisitedURLs(base::BindOnce(&Handler::SeedBillboardHistoryCheck,
        weak_factory_.GetWeakPtr(), id, history, top_sites, std::move(expected), attempt));
  }
  void SeedBillboardHistoryCheck(std::string id, history::HistoryService* history,
                                 scoped_refptr<history::TopSites> top_sites,
                                 std::set<std::string> expected, int attempt,
                                 const history::MostVisitedURLList& sites) {
    std::set<GURL> prepopulated;
    for (const auto& page : top_sites->GetPrepopulatedPages())
      prepopulated.insert(page.most_visited.url);
    base::ListValue items;
    std::set<std::string> seen;
    // The acceptance fixture launches every case against its own local
    // http://127.0.0.1:<port>/initial control page as a genuine
    // command-line-URL navigation, so it is already real, segment-crediting
    // history before this op ever runs. It (or any other IP-literal host)
    // is fixture bootstrap noise, never a real site a user browsed to:
    // delete it from history so a later production TopSites read doesn't
    // show it either, then retry rather than filtering it only here.
    std::vector<GURL> noise;
    for (const auto& site : sites) {
      if (site.url.SchemeIsHTTPOrHTTPS() && site.url.HostIsIPAddress())
        noise.push_back(site.url);
    }
    for (const auto& site : sites) {
      if (!site.url.SchemeIsHTTPOrHTTPS() || prepopulated.contains(site.url) ||
          site.url.HostIsIPAddress()) continue;
      std::string key(site.url.host());
      if (base::StartsWith(key, "www.")) key.erase(0, 4);
      seen.insert(key);
      items.Append(base::DictValue().Set("url", site.url.spec())
          .Set("key", key).Set("title", base::UTF16ToUTF8(site.title)));
    }
    // Even once seen == expected, noise left in real history (confirmed, not
    // just filtered from this reply) would still surface the next time
    // something else reads real TopSites, e.g. the Start Page's own
    // production topSites read later in the same acceptance scenario. Keep
    // retrying until a fresh read confirms it's actually gone.
    if (seen != expected || !noise.empty()) {
      if (attempt >= 40) {
        std::vector<std::string> seen_list(seen.begin(), seen.end());
        std::vector<std::string> expected_list(expected.begin(), expected.end());
        Reply(id, false, base::Value(
            "Billboard history seeding did not reach the expected ranking. seen=[" +
            base::JoinString(seen_list, ",") + "] expected=[" +
            base::JoinString(expected_list, ",") + "] rawCount=" +
            base::NumberToString(sites.size())));
        return;
      }
      if (!noise.empty()) history->DeleteURLs(noise);
      base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
          base::BindOnce(&Handler::SeedBillboardHistorySync, weak_factory_.GetWeakPtr(),
                         std::move(id), history, top_sites, std::move(expected), attempt + 1),
          base::Milliseconds(100));
      return;
    }
    Reply(id, true, base::Value(std::move(items)));
  }
  base::CancelableTaskTracker billboard_seed_tracker_;
  std::unique_ptr<RenderViewContextMenuBase> test_link_menu_;
  std::optional<int64_t> test_quiet_delay_;
  std::map<int, int64_t> test_quiet_ages_;
  void WaitForTestQuietSweep(const std::string& id) {
    if (!auto_running_) {
      test_quiet_delay_.reset();
      test_quiet_ages_.clear();
      Reply(id, true, base::Value(true)); return;
    }
    base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
        base::BindOnce(&Handler::WaitForTestQuietSweep, weak_factory_.GetWeakPtr(), id),
        base::Milliseconds(20));
  }
#endif
  // Every reply, synchronous or not, re-checks the host before touching it.
  void Reply(const std::string& id, bool success, base::Value result) {
    if (!IsIslandHost() || !IsJavascriptAllowed()) return;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    auto test = test_calls_.find(id);
    if (test != test_calls_.end()) {
      if (test->second.complete) return;
      test->second.complete = true;
      test->second.success = success;
      test->second.result = result.Clone();
      web_ui()->CallJavascriptFunctionUnsafe("blancTestReply",
          base::Value(id.substr(std::string_view("blanc-test-").size())),
          base::Value(success), result);
      return;
    }
#endif
    web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeReply", base::Value(id),
                                           base::Value(success), result);
  }
  base::WeakPtr<views::Widget> quiet_settings_;
  void ShowQuietSettings(BrowserWindowInterface* browser) {
    if (quiet_settings_) { quiet_settings_->Activate(); return; }
    auto* prefs = g_browser_process->local_state();
    if (!prefs || !prefs->FindPreference(kQuietDelay)) return;
    const auto& strings = blanc::quiet::GetSettingsStrings(
        g_browser_process->GetApplicationLocale());
    auto dialog = std::make_unique<views::DialogDelegate>();
    dialog->SetTitle(std::u16string(strings.title));
    dialog->SetButtons(static_cast<int>(ui::mojom::DialogButton::kOk) |
                       static_cast<int>(ui::mojom::DialogButton::kCancel));
    dialog->SetButtonLabel(ui::mojom::DialogButton::kOk, std::u16string(strings.save));
    dialog->SetButtonLabel(ui::mojom::DialogButton::kCancel, std::u16string(strings.cancel));
    dialog->set_fixed_width(420);
    auto content = std::make_unique<views::View>();
    content->SetLayoutManager(std::make_unique<views::BoxLayout>(
        views::BoxLayout::Orientation::kVertical, gfx::Insets(20), 12));
    auto* label = content->AddChildView(std::make_unique<views::Label>(
        std::u16string(strings.label)));
    label->SetHorizontalAlignment(gfx::ALIGN_LEFT);
    std::vector<ui::SimpleComboboxModel::Item> items;
    for (const auto value : {strings.off, strings.after_30m, strings.after_1h, strings.after_6h})
      items.emplace_back(std::u16string(value));
    auto* combo = content->AddChildView(std::make_unique<views::Combobox>(
        std::make_unique<ui::SimpleComboboxModel>(std::move(items))));
    combo->GetViewAccessibility().SetName(*label);
    const auto value = prefs->GetString(kQuietDelay);
    combo->SetSelectedIndex(value == "off" ? 0 : value == "30m" ? 1 : value == "6h" ? 3 : 2);
    auto* help = content->AddChildView(std::make_unique<views::Label>(
        std::u16string(strings.help)));
    help->SetMultiLine(true); help->SetHorizontalAlignment(gfx::ALIGN_LEFT);
    dialog->SetContentsView(std::move(content));
    dialog->SetAcceptCallback(base::BindOnce([](views::Combobox* combo) {
      constexpr std::array<const char*, 4> values = {"off", "30m", "1h", "6h"};
      const size_t index = combo->GetSelectedIndex().value_or(2);
      if (index >= std::size(values)) return;
      auto* prefs = g_browser_process->local_state();
      if (prefs) { prefs->SetString(kQuietDelay, values[index]); prefs->CommitPendingWrite(); }
    }, base::Unretained(combo)));
    quiet_settings_ = views::DialogDelegate::CreateDialogWidget(std::move(dialog),
        browser->GetWindow()->GetNativeWindow(), gfx::NativeView())->GetWeakPtr();
    quiet_settings_->Show();
  }
  using ArchiveDone = base::OnceCallback<void(base::DictValue)>;
  struct ArchivePass {
    base::WeakPtr<BrowserWindowInterface> browser;
    std::vector<base::WeakPtr<content::WebContents>> candidates;
    base::ListValue archived, closed;
    size_t next = 0;
    bool close_pending = false;
    ArchiveDone done;
  };
  bool archive_running_ = false;
  bool archive_power_observing_ = false;
  base::ScopedObservation<history::HistoryService, history::HistoryServiceObserver> archive_history_{this};
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  int archive_activate_after_probe_ = -1;
#endif
  void ResetArchiveGrace() {
    ArchiveRuntime::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile())->grace = base::Time::Now() + base::Minutes(10);
  }
  static base::DictValue ArchiveSkipped(const char* reason) {
    return base::DictValue().Set("archived", base::ListValue()).Set("closed", base::ListValue()).Set("skippedReason", reason);
  }
  bool ArchiveAllowed(BrowserWindowInterface* browser, content::WebContents* tab) {
    if (!browser || !tab || browser->GetProfile()->IsOffTheRecord() || IsOverlayGlanceTab(tab) ||
        tab->GetBrowserContext()->IsOffTheRecord() || tab->GetUserData(blanc::kHeldPageKey)) return false;
    const auto delay = ArchiveDelay(browser->GetProfile());
    if (!delay || base::Time::Now() < ArchiveRuntime::Get(browser->GetProfile())->grace) return false;
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner || owner->space_busy || owner->space_expected || owner->initial_window_save_failed) return false;
    auto* model = browser->GetTabStripModel(); const int at = model->GetIndexOfWebContents(tab);
    const auto now = base::Time::Now(), viewed = ArchiveViewed::Get(tab)->at;
    if (at < 0 || at == model->active_index() || TabPinned(model, at) || model->GetTabGroupForTab(at) ||
        model->GetSplitForTab(at) || tabs::TabInterface::GetFromContents(tab)->IsVisible() ||
        tab->IsLoading() || tab->GetController().GetPendingEntry() || viewed.is_null() ||
        viewed > now || now - viewed < *delay || tab->IsCurrentlyAudible() || TabIsCapturing(tab) ||
        HasBeforeUnloadHandler(tab)) return false;
    auto* lifecycle = resource_coordinator::TabLifecycleUnitExternal::FromWebContents(tab);
    if (lifecycle && lifecycle->GetTabState() == ::mojom::LifecycleUnitState::DISCARDED) return false;
    auto* permissions = permissions::PermissionRequestManager::FromWebContents(tab);
    if (!permissions || permissions->IsRequestInProgress()) return false;
    const auto url = tab->GetLastCommittedURL();
    const bool blank = IsRegularStartPage(url) || tab->GetVisibleURL() == GURL("chrome://newtab/");
    if (!blank && !url.SchemeIsHTTPOrHTTPS()) return false;
    auto* media = blanc::quiet::MediaHistory::Get(tab);
    // Fail closed on an unknown/inherited document policy; never turn a
    // sandboxed page into an unrestricted archive navigation.
    if (!blank && (!media->known() || media->used() || !media->policy_known() ||
        HasInheritedDocumentPolicy(tab) ||
        tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll))) return false;
    bool children = false;
    GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* other) {
      auto* strip = other->GetTabStripModel();
      for (int i = 0; i < strip->count(); ++i) {
        auto* child = strip->GetWebContentsAt(i);
        if (child != tab && ((child->GetOpener() && content::WebContents::FromRenderFrameHost(child->GetOpener()) == tab) ||
            child->GetFirstWebContentsInLiveOriginalOpenerChain() == tab)) children = true;
      }
      return !children;
    });
    return !children;
  }
  void ArchiveNext(std::shared_ptr<ArchivePass> pass) {
    if (!pass->browser || pass->next >= pass->candidates.size()) {
      archive_running_ = false;
      auto* profile = Profile::FromWebUI(web_ui())->GetOriginalProfile();
      ArchiveRuntime::Get(profile)->busy = false;
      if (!pass->archived.empty()) {
        auto notice = profile->GetPrefs()->GetDict(kArchiveNoticePref).Clone();
        if (!notice.FindString("state") || *notice.FindString("state") != "done") {
          notice.Set("state", "pending"); notice.Set("count", notice.FindInt("count").value_or(0) + static_cast<int>(pass->archived.size()));
          profile->GetPrefs()->SetDict(kArchiveNoticePref, std::move(notice));
          profile->GetPrefs()->CommitPendingWrite();
        }
      }
      std::move(pass->done).Run(base::DictValue().Set("archived", std::move(pass->archived))
          .Set("closed", std::move(pass->closed)).Set("skippedReason", pass->close_pending ? base::Value("close-pending") : base::Value()));
      return;
    }
    auto tab = pass->candidates[pass->next++];
    if (!tab || !ArchiveAllowed(pass->browser.get(), tab.get())) { ArchiveNext(pass); return; }
    const auto document = tab->GetPrimaryMainFrame()->GetWeakDocumentPtr();
    blanc::quiet::DirtyProbe::Run(tab.get(), base::BindOnce(
        [](base::WeakPtr<Handler> self, std::shared_ptr<ArchivePass> pass,
           base::WeakPtr<content::WebContents> tab, content::WeakDocumentPtr document, blanc::quiet::DirtyResult probe) {
          if (!self) return;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
          if (tab && pass->browser && self->archive_activate_after_probe_ == sessions::SessionTabHelper::IdForTab(tab.get()).id()) {
            self->archive_activate_after_probe_ = -1;
            auto* model = pass->browser->GetTabStripModel(); const int at = model->GetIndexOfWebContents(tab.get());
            if (at >= 0) model->ActivateTabAt(at);
          }
#endif
          if (!probe.complete || probe.dirty || !tab || !document.AsRenderFrameHostIfValid() ||
              document.AsRenderFrameHostIfValid() != tab->GetPrimaryMainFrame() ||
              !self->ArchiveAllowed(pass->browser.get(), tab.get())) { self->ArchiveNext(pass); return; }
          self->ArchiveSave(pass, tab, document);
        }, weak_factory_.GetWeakPtr(), pass, tab, document));
  }
  void ArchiveSave(std::shared_ptr<ArchivePass> pass, base::WeakPtr<content::WebContents> tab,
                   content::WeakDocumentPtr document) {
    auto* profile = pass->browser->GetProfile();
    const auto url = tab->GetLastCommittedURL();
    if (!url.SchemeIsHTTPOrHTTPS()) {
      ArchiveClose(pass, tab, ""); return;
    }
    const std::string entry_id = base::Uuid::GenerateRandomV4().AsLowercaseString();
    const auto* owner = GetOwner(web_ui()->GetWebContents());
    const auto* items = profile->GetPrefs()->GetDict("blanc.spaces.meta").FindDict("items");
    const auto* space = items && owner ? items->FindDict(owner->space_name) : nullptr;
    const auto* space_name = space ? space->FindString("name") : nullptr;
    auto entry = base::DictValue().Set("id", entry_id).Set("url", url.spec())
        .Set("title", base::UTF16ToUTF8(tab->GetTitle().substr(0, 4096))).Set("customTitle", CustomTabName(tab.get()))
        .Set("favicon", base::Value()).Set("archivedAt", base::Time::Now().InMillisecondsFSinceUnixEpoch())
        .Set("lastViewedAt", ArchiveViewed::Get(tab.get())->at.InMillisecondsFSinceUnixEpoch())
        .Set("spaceName", space_name ? *space_name : "");
    auto entries = ArchiveEntries(profile); entries.Insert(entries.begin(), base::Value(std::move(entry)));
    if (entries.size() > 500) entries.EraseValue(entries.back());
    profile->GetPrefs()->SetList(kArchiveEntriesPref, std::move(entries));
    ArchiveRuntime::Get(profile)->pending.insert(entry_id);
    // Commit and read back the metadata before closing a live page. A failed
    // write retains the page. While awaiting disk, the row cannot be restored.
    profile->GetPrefs()->CommitPendingWrite(base::BindOnce(
      [](base::WeakPtr<Handler> self, std::shared_ptr<ArchivePass> pass, base::WeakPtr<content::WebContents> tab,
         content::WeakDocumentPtr document, std::string entry_id, base::FilePath prefs_path) {
        base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
          base::BindOnce([](base::FilePath path, std::string id) {
            std::string bytes; if (!base::ReadFileToString(path, &bytes)) return false;
            auto prefs = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_RFC);
            const auto* rows = prefs ? prefs->FindListByDottedPath(kArchiveEntriesPref) : nullptr;
            return rows && std::ranges::any_of(*rows, [&](const auto& row) {
              return row.is_dict() && row.GetDict().FindString("id") && *row.GetDict().FindString("id") == id;
            });
          }, prefs_path, entry_id),
          base::BindOnce([](base::WeakPtr<Handler> self, std::shared_ptr<ArchivePass> pass,
              base::WeakPtr<content::WebContents> tab, content::WeakDocumentPtr document, std::string id, bool saved) {
            if (!self) return;
            if (!saved || !tab || !document.AsRenderFrameHostIfValid() || document.AsRenderFrameHostIfValid() != tab->GetPrimaryMainFrame() ||
                !self->ArchiveAllowed(pass->browser.get(), tab.get())) { self->ArchiveRollback(id); self->ArchiveNext(pass); return; }
            // The user could have typed while the metadata was being flushed.
            blanc::quiet::DirtyProbe::Run(tab.get(), base::BindOnce([](base::WeakPtr<Handler> self,
                std::shared_ptr<ArchivePass> pass, base::WeakPtr<content::WebContents> tab,
                content::WeakDocumentPtr document, std::string id, blanc::quiet::DirtyResult result) {
              if (!self) return;
              if (!result.complete || result.dirty || !tab || !document.AsRenderFrameHostIfValid() ||
                  document.AsRenderFrameHostIfValid() != tab->GetPrimaryMainFrame() || !self->ArchiveAllowed(pass->browser.get(), tab.get())) {
                self->ArchiveRollback(id); self->ArchiveNext(pass); return;
              }
              self->ArchiveClose(pass, tab, id);
            }, self, pass, tab, document, id));
          }, self, pass, tab, document, entry_id));
      }, weak_factory_.GetWeakPtr(), pass, tab, document, entry_id, profile->GetPath().AppendASCII("Preferences")));
  }
  void ArchiveRollback(const std::string& id) {
    auto* profile = Profile::FromWebUI(web_ui())->GetOriginalProfile();
    auto rows = profile->GetPrefs()->GetList(kArchiveEntriesPref).Clone();
    rows.EraseIf([&](const auto& row) { return row.is_dict() && row.GetDict().FindString("id") && *row.GetDict().FindString("id") == id; });
    profile->GetPrefs()->SetList(kArchiveEntriesPref, std::move(rows)); profile->GetPrefs()->CommitPendingWrite();
    ArchiveRuntime::Get(profile)->pending.erase(id);
  }
  void ArchiveClosed(std::shared_ptr<ArchivePass> pass, base::WeakPtr<content::WebContents> tab,
                     std::string tab_id, std::string entry_id, base::TimeTicks deadline) {
    if (pass->browser && tab && pass->browser->GetTabStripModel()->GetIndexOfWebContents(tab.get()) >= 0) {
      if (base::TimeTicks::Now() < deadline) {
        base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
            base::BindOnce(&Handler::ArchiveClosed, weak_factory_.GetWeakPtr(), pass, tab, tab_id, entry_id, deadline),
            base::Milliseconds(20));
        return;
      }
      // Native unload can outlive a close request. Keep the durable recovery
      // row if it is still pending; never report an open page as closed.
      ArchiveViewed::Get(tab.get())->Set(base::Time::Now());
      ArchiveRuntime::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile())->pending.erase(entry_id);
      pass->close_pending = true; ArchiveNext(pass); return;
    }
    if (!entry_id.empty()) {
      ArchiveRuntime::Get(Profile::FromWebUI(web_ui())->GetOriginalProfile())->pending.erase(entry_id);
      pass->archived.Append(tab_id);
    }
    pass->closed.Append(tab_id); ArchiveNext(pass);
  }
  void ArchiveClose(std::shared_ptr<ArchivePass> pass, base::WeakPtr<content::WebContents> tab, const std::string& entry_id) {
    const auto tab_id = base::NumberToString(sessions::SessionTabHelper::IdForTab(tab.get()).id());
    auto* model = pass->browser->GetTabStripModel();
    model->CloseWebContentsAt(model->GetIndexOfWebContents(tab.get()), TabCloseTypes::CLOSE_NONE);
    ArchiveClosed(pass, tab, tab_id, entry_id, base::TimeTicks::Now() + base::Seconds(5));
  }
  void RunArchiveSweep(ArchiveDone done) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner || owner->browser->GetProfile()->IsOffTheRecord()) { std::move(done).Run(ArchiveSkipped("private")); return; }
    auto* profile = owner->browser->GetProfile(); auto* runtime = ArchiveRuntime::Get(profile);
    if (archive_running_ || runtime->busy || !runtime->pending.empty()) { std::move(done).Run(ArchiveSkipped("busy")); return; }
    ArchiveEntries(profile);  // Expire disk metadata even with archiving off.
    if (!ArchiveDelay(profile)) { std::move(done).Run(ArchiveSkipped("off")); return; }
    const auto now = base::Time::Now();
    if (!runtime->last_tick.is_null() && (now < runtime->last_tick || now - runtime->last_tick > base::Minutes(1))) ResetArchiveGrace();
    runtime->last_tick = now;
    if (now < runtime->grace) { std::move(done).Run(ArchiveSkipped("grace")); return; }
    if (FirstRunPending() || owner->space_busy || owner->space_expected || auto_running_) { std::move(done).Run(ArchiveSkipped("busy")); return; }
    auto pass = std::make_shared<ArchivePass>(); pass->browser = owner->browser->GetWeakPtr(); pass->done = std::move(done);
    auto* model = owner->browser->GetTabStripModel();
    for (int i = 0; i < model->count(); ++i) {
      auto* tab = model->GetWebContentsAt(i);
      if (ArchiveAllowed(owner->browser, tab)) pass->candidates.push_back(tab->GetWeakPtr());
    }
    std::ranges::stable_sort(pass->candidates, [](const auto& a, const auto& b) { return ArchiveViewed::Get(a.get())->at < ArchiveViewed::Get(b.get())->at; });
    if (pass->candidates.size() > 20) pass->candidates.resize(20);
    archive_running_ = true; runtime->busy = true; ArchiveNext(pass);
  }

  static constexpr char kQuietDelay[] = "blanc.prototype.quiet_delay";
  base::RepeatingTimer auto_timer_;
  PrefChangeRegistrar island_prefs_;
  bool auto_running_ = false;
  int64_t last_auto_wall_ = 0;
  base::TimeTicks auto_grace_ = base::TimeTicks::Now();
  std::optional<int64_t> AutoDelay() {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    if (test_quiet_delay_) return test_quiet_delay_;
#endif
    auto* prefs = g_browser_process->local_state();
    if (!prefs || !prefs->FindPreference(kQuietDelay)) return std::nullopt;
    return blanc::quiet::DelayMilliseconds(prefs->GetString(kQuietDelay));
  }
  bool AutoAvailable() {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    return owner && !owner->space_busy && owner->pending_ratio_writes == 0 &&
        !owner->initial_window_save_failed &&
        (!owner->initial_window_save_started || owner->initial_window_saved) &&
        !SessionRestore::IsRestoring(owner->browser->GetProfile()) &&
        split_closes_.empty() && history_saves_.empty() &&
        std::string_view(blanc::BlockerHealth()) == "ready" &&
        !net::NetworkChangeNotifier::IsOffline();
  }
  bool AutoDue(content::WebContents* tab) {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    if (tab) {
      const auto age = test_quiet_ages_.find(sessions::SessionTabHelper::IdForTab(tab).id());
      if (age != test_quiet_ages_.end()) return blanc::quiet::IdleDue(age->second, AutoDelay());
    }
#endif
    return tab && blanc::quiet::IdleDue((base::TimeTicks::Now() -
        std::max(tab->GetLastActiveTimeTicks(), auto_grace_)).InMilliseconds(), AutoDelay());
  }
  void AutoNext(base::WeakPtr<BrowserWindowInterface> browser,
                std::shared_ptr<std::vector<base::WeakPtr<content::WebContents>>> candidates,
                size_t position) {
    if (!browser || !AutoAvailable() || !AutoDelay()) {
      auto_running_ = false; return;
    }
    while (position < candidates->size()) {
      auto tab = (*candidates)[position++];
      if (!tab || !AutoDue(tab.get()) || !QuietAllowed(browser.get(), tab.get())) continue;
      auto document = tab->GetPrimaryMainFrame()->GetWeakDocumentPtr();
      blanc::quiet::DirtyProbe::Run(tab.get(), base::BindOnce(
          [](base::WeakPtr<Handler> self, base::WeakPtr<BrowserWindowInterface> browser,
             std::shared_ptr<std::vector<base::WeakPtr<content::WebContents>>> candidates,
             size_t position, base::WeakPtr<content::WebContents> tab,
             content::WeakDocumentPtr document, blanc::quiet::DirtyResult result) {
            if (!self) return;
            if (self->AutoAvailable() && self->AutoDue(tab.get()))
              self->CompleteQuiet(browser, tab, document, result, true);
            self->AutoNext(browser, candidates, position);
          }, weak_factory_.GetWeakPtr(), browser, candidates, position, tab, document));
      return;
    }
    auto_running_ = false;
  }
  void AutoTick() {
    RunArchiveSweep(base::DoNothing());
    const int64_t wall = base::Time::Now().InMillisecondsSinceUnixEpoch();
    if (blanc::quiet::SweepClockJump(last_auto_wall_, wall)) {
      last_auto_wall_ = wall; auto_grace_ = base::TimeTicks::Now(); return;
    }
    last_auto_wall_ = wall;
    if (auto_running_ || !AutoDelay() || !AutoAvailable()) return;
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner || owner->space_busy) return;
    auto candidates = std::make_shared<std::vector<base::WeakPtr<content::WebContents>>>();
    auto* model = owner->browser->GetTabStripModel();
    for (int i = 0; i < model->count(); ++i) candidates->push_back(model->GetWebContentsAt(i)->GetWeakPtr());
    std::ranges::sort(*candidates, [](const auto& a, const auto& b) {
      return a && b ? a->GetLastActiveTimeTicks() < b->GetLastActiveTimeTicks() : bool(a) > bool(b);
    });
    auto_running_ = true;
    AutoNext(owner->browser->GetWeakPtr(), candidates, 0);
  }
  bool QuietAllowed(BrowserWindowInterface* browser, content::WebContents* tab,
                    bool explicit_quiet = false) {
    if (!browser || !tab) return false;
    auto* model = browser->GetTabStripModel();
    const int index = model->GetIndexOfWebContents(tab);
    if (IsOverlayGlanceTab(tab)) return false;
    if (index < 0 || index == model->active_index() || tab->IsLoading() ||
        tab->GetController().GetPendingEntry() || (!explicit_quiet && TabPinned(model, index)) ||
        tab->IsAudioMuted() || tab->IsCurrentlyAudible() || TabIsCapturing(tab) ||
        !tab->GetLastCommittedURL().SchemeIsHTTPOrHTTPS()) return false;
    // A page reached by POST would show Chromium's resubmit-confirmation
    // prompt on reload; waking it after discard reloads the committed entry,
    // so a non-refetchable POST page must never be quieted.
    auto* committed_entry = tab->GetController().GetLastCommittedEntry();
    if (committed_entry && committed_entry->GetHasPostData()) return false;
    const auto split = model->GetSplitForTab(index);
    if (split && model->active_index() >= 0 && split == model->GetSplitForTab(model->active_index())) return false;
    auto* media = blanc::quiet::MediaHistory::Get(tab);
    if (!media->known() || media->used() || !media->policy_known() || media->inherited_policy() ||
        HasInheritedSandbox(tab) ||
        tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) return false;
    auto* permissions = permissions::PermissionRequestManager::FromWebContents(tab);
    if (!permissions || permissions->IsRequestInProgress()) return false;
    bool blocked = tab->HasOpener() || tab->HasLiveOriginalOpenerChain();
    size_t discarded = 0;
    GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* candidate) {
      auto* tabs = candidate->GetTabStripModel();
      for (int i = 0; i < tabs->count(); ++i) {
        auto* other = tabs->GetWebContentsAt(i);
        if (other != tab && (other->GetFirstWebContentsInLiveOriginalOpenerChain() == tab ||
            (other->GetOpener() && content::WebContents::FromRenderFrameHost(other->GetOpener()) == tab))) blocked = true;
        // Shipping's recovery ceiling is browser-wide, including private
        // windows, rather than a separate allowance for each profile.
        auto* lifecycle = resource_coordinator::TabLifecycleUnitExternal::FromWebContents(other);
        if (lifecycle && lifecycle->GetTabState() == ::mojom::LifecycleUnitState::DISCARDED) ++discarded;
      }
      return true;
    });
    tab->GetPrimaryMainFrame()->ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
      blocked |= !frame->IsRenderFrameLive() || frame->GetSuddenTerminationDisablerState(
          blink::mojom::SuddenTerminationDisablerType::kBeforeUnloadHandler);
    });
    if (blocked || discarded >= 50 || !performance_manager::PerformanceManager::IsAvailable()) return false;
    auto page = performance_manager::PerformanceManager::GetPrimaryPageNodeForWebContents(tab);
    auto* policy = performance_manager::policies::DiscardEligibilityPolicy::GetFromGraph(
        performance_manager::PerformanceManager::GetGraph());
    if (!page || !policy) return false;
    std::vector<performance_manager::policies::CannotDiscardReason> reasons;
    const auto eligibility = policy->CanDiscard(page.get(),
        performance_manager::policies::DiscardEligibilityPolicy::DiscardReason::PROACTIVE, true, &reasons);
    if (eligibility == performance_manager::policies::CanDiscardResult::kEligible) return true;
    // An explicit Quiet command may quiet a pin, as shipping's sleepTab does.
    // All other Chromium protections still apply; never treat an arbitrary
    // protected/disallowed result as permission to discard.
    return explicit_quiet &&
        eligibility == performance_manager::policies::CanDiscardResult::kProtected &&
        !reasons.empty() && std::ranges::all_of(reasons, [](auto reason) {
          return reason == performance_manager::policies::CannotDiscardReason::kPinnedTab;
        });
  }
  bool CompleteQuiet( base::WeakPtr<BrowserWindowInterface> browser,
                   base::WeakPtr<content::WebContents> tab, content::WeakDocumentPtr document,
                   blanc::quiet::DirtyResult result, bool discard, bool explicit_quiet = false) {
    if (!result.complete || result.dirty || result.deep_scrolled ||
        !tab || !document.AsRenderFrameHostIfValid() ||
        document.AsRenderFrameHostIfValid() != tab->GetPrimaryMainFrame() ||
        !QuietAllowed(browser.get(), tab.get(), explicit_quiet)) {
      return false;
    }
    if (!discard) return true;
    // The eligibility and dirty checks above just ran synchronously. EXTERNAL
    // avoids only the redundant pin veto in the discard helper.
    return DiscardPage(tab.get(), explicit_quiet);
  }
  void QuietProbed(std::string id, bool discard, bool explicit_quiet, base::WeakPtr<BrowserWindowInterface> browser,
                   base::WeakPtr<content::WebContents> tab, content::WeakDocumentPtr document,
                   blanc::quiet::DirtyResult result) {
    Reply(id, true, base::Value(CompleteQuiet(browser, tab, document, result, discard, explicit_quiet)));
  }
  class SplitCloseWatch : public content::WebContentsObserver {
   public:
    SplitCloseWatch(content::WebContents* tab, bool pinned,
                    base::RepeatingClosure cancelled)
        : content::WebContentsObserver(tab), pinned_(pinned),
          cancelled_(std::move(cancelled)) {}
    void WebContentsDestroyed() override {
      // Match TabRestoreService's exclusion of initial tabs and an unpinned
      // New Tab with no other navigation, and of private tabs, which are never
      // recorded (D1). Pinned/navigated New Tabs still need their historical
      // entry flushed; the surviving session always does.
      auto& controller = web_contents()->GetController();
      without_history_ = blanc::private_tabs::IsPrivateTab(web_contents()) ||
                         controller.IsInitialBlankNavigation() ||
                         controller.GetEntryCount() == 0 ||
          (!pinned_ && controller.GetEntryCount() == 1 &&
           controller.GetEntryAtIndex(0)->GetVirtualURL() ==
               GURL("chrome://newtab/"));
    }
    bool without_history() const { return without_history_; }
    void BeforeUnloadFired(bool proceed) override { if (!proceed) cancelled_.Run(); }
    void BeforeUnloadDialogCancelled() override { cancelled_.Run(); }
   private:
    const bool pinned_;
    base::RepeatingClosure cancelled_;
    bool without_history_ = false;
  };
  struct PendingSplitClose {
    base::WeakPtr<BrowserWindowInterface> browser;
    std::vector<int> tabs;
    std::vector<std::unique_ptr<SplitCloseWatch>> watches;
    bool cancelled = false;
    bool single_tab = false;
    int replacement_blank_id = -1;
  };
  std::map<std::string, PendingSplitClose> split_closes_;
  void SplitCloseCancelled(std::string id) {
    auto it = split_closes_.find(id);
    if (it == split_closes_.end()) return;
    if (!it->second.cancelled && !it->second.single_tab && it->second.browser &&
        !it->second.browser->GetProfile()->IsOffTheRecord())
      ++SessionRepair(it->second.browser->GetProfile())->generation;
    it->second.cancelled = true;
  }
  void SplitCloseSaved(std::string id, bool cancelled, bool saved) {
    if (!split_closes_.erase(id)) return;
    Reply(id, saved && !cancelled, saved ?
        (cancelled ? base::Value("Split closure cancelled; partial history and session saved.") : base::Value()) :
        base::Value("Split history/session persistence failed; recovery is not acknowledged."));
  }
  void SplitSessionSaved(std::string id, bool cancelled, bool saved) {
    auto it = split_closes_.find(id);
    if (it == split_closes_.end()) return;
    if (!saved || !it->second.browser) { SplitCloseSaved(id, cancelled, false); return; }
    auto* service = ClosedService(it->second.browser->GetProfile());
    if (!service) { SplitCloseSaved(id, cancelled, false); return; }
    service->SaveAndFlush(base::BindOnce(&Handler::SplitCloseSaved,
        weak_factory_.GetWeakPtr(), id, cancelled));
  }
  void CheckSplitClose(std::string id) {
    auto it = split_closes_.find(id);
    if (it == split_closes_.end()) return;
    auto* browser = it->second.browser.get();
    if (!browser) { SplitCloseSaved(id, false, false); return; }
    auto* model = browser->GetTabStripModel();
    bool surviving = false;
    for (int i = 0; i < model->count(); ++i)
      for (int tab_id : it->second.tabs)
        surviving |= sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == tab_id;
    if (surviving && !it->second.cancelled) {
      base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
          base::BindOnce(&Handler::CheckSplitClose, weak_factory_.GetWeakPtr(), id), base::Milliseconds(25));
      return;
    }
    const bool cancelled = it->second.cancelled;
    // A page that answered Stay must not join a later, unrelated close.
    for (int i = 0; i < model->count(); ++i)
      if (std::ranges::contains(it->second.tabs, sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id()))
        model->GetWebContentsAt(i)->RemoveUserData(kClosedBatchKey);

    if (it->second.single_tab) {
      const bool without_history = it->second.watches.front()->without_history();
      const int replacement = it->second.replacement_blank_id;
      split_closes_.erase(it);
      // Closing the last tab creates a blank replacement. Once unload really
      // completed, focus its address field just as Cmd+T does. A cancelled
      // close or a later tab switch must not steal the user's keyboard.
      auto* active = browser->GetTabStripModel()->GetActiveWebContents();
      if (!cancelled && active && replacement >= 0 &&
          sessions::SessionTabHelper::IdForTab(active).id() == replacement)
        OpenIsland(browser, true);
      // A cancelled native unload is a normal outcome, not a storage failure.
      if (cancelled) Reply(id, true, base::Value(false));
      else SaveClosedHistory(id, browser->GetProfile(), without_history);
      return;
    }
    base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
        base::BindOnce(&Handler::SplitCloseSaved, weak_factory_.GetWeakPtr(), id, cancelled, false), base::Seconds(9));
    if (browser->GetProfile()->IsOffTheRecord()) { SplitCloseSaved(id, cancelled, true); return; }
    if (!cancelled) {
      // Like single-tab close, acknowledge the surviving session as well as
      // history. An entirely initial/uncommitted pair legitimately produces
      // no historical entry, but its session removal must still be durable.
      const bool without_history = std::ranges::all_of(it->second.watches,
          [](const auto& watch) { return watch->without_history(); });
      split_closes_.erase(it);
      SaveClosedHistory(id, browser->GetProfile(), without_history);
      return;
    }
    auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile());
    if (!service) { SplitCloseSaved(id, cancelled, false); return; }
    // Run after unload callbacks unwind, capturing only actual surviving tabs.
    service->ResetFromCurrentBrowsers(kBlancSessionReset);
    service->SaveAndFlushSession(base::BindOnce(&Handler::SplitSessionSaved,
        weak_factory_.GetWeakPtr(), id, cancelled));
  }
  void ClosedHistorySaved(std::string id, bool saved) {
    if (!history_saves_.erase(id)) return;
    history_optional_.erase(id);
    Reply(id, saved, saved ? base::Value() :
        base::Value("Tab closed, but history persistence failed or timed out."));
  }
  base::ListValue ClosedSessionState(Profile* profile) {
    base::ListValue windows;
    GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
      if (browser->GetProfile() != profile || IsHoldWindow(browser)) return true;
      auto* model = browser->GetTabStripModel();
      base::ListValue tabs;
      for (int i = 0; i < model->count(); ++i) {
        auto* contents = model->GetWebContentsAt(i);
        base::DictValue tab;
        tab.Set("id", sessions::SessionTabHelper::IdForTab(contents).id());
        tab.Set("url", contents->GetLastCommittedURL().spec());
        tab.Set("loading", contents->IsLoading());
        tab.Set("pinned", TabPinned(model, i));
        // Layout changes can race the backend write without changing tab IDs,
        // URLs or selection. Rebuild again before acknowledging those changes.
        if (const auto split = model->GetSplitForTab(i)) {
          const auto* data = model->GetSplitData(*split);
          tab.Set("splitStart", static_cast<int>(data->GetIndexRange().start()));
          tab.Set("splitEnd", static_cast<int>(data->GetIndexRange().end()));
          tab.Set("splitLayout", static_cast<int>(data->visual_data()->split_layout()));
          tab.Set("splitRatio", data->visual_data()->split_ratio());
        }
        tabs.Append(std::move(tab));
      }
      windows.Append(base::DictValue().Set("selected", model->active_index())
          .Set("tabs", std::move(tabs)));
      return true;
    });
    return windows;
  }
  void RetryClosedSession(std::string id, base::WeakPtr<Profile> profile) {
    if (!history_saves_.contains(id)) return;
    auto* session = profile ? SessionServiceFactory::GetForProfile(profile.get()) : nullptr;
    if (!session) { ClosedHistorySaved(id, false); return; }
    history_saves_[id] = SessionRepair(profile.get())->generation;
    auto state = ClosedSessionState(profile.get());
    session->ResetFromCurrentBrowsers(kBlancSessionReset);
    session->SaveAndFlushSession(base::BindOnce(&Handler::ClosedSessionRetried,
        weak_factory_.GetWeakPtr(), id, profile, std::move(state)));
  }
  void ClosedRetrySaved(std::string id, base::WeakPtr<Profile> profile,
                        base::ListValue state, bool saved) {
    if (!history_saves_.contains(id)) return;
    if (saved && profile && (state != ClosedSessionState(profile.get()) ||
        history_saves_.at(id) != SessionRepair(profile.get())->generation)) {
      RetryClosedSession(id, profile);
      return;
    }
    if (saved && profile)
      SessionRepair(profile.get())->saved_generation = history_saves_.at(id);
    ClosedHistorySaved(id, saved && profile);
  }
  void ClosedSessionRetried(std::string id, base::WeakPtr<Profile> profile,
                            base::ListValue state, bool saved) {
    if (!history_saves_.contains(id)) return;
    auto* service = saved && profile ? ClosedService(profile.get()) : nullptr;
    if (!service) { ClosedHistorySaved(id, false); return; }
    if (history_optional_.contains(id) && service->entries().empty()) {
      ClosedRetrySaved(id, profile, std::move(state), true);
      return;
    }
    service->SaveAndFlush(base::BindOnce(&Handler::ClosedRetrySaved,
        weak_factory_.GetWeakPtr(), id, profile, std::move(state)));
  }
  void SaveClosedHistory(std::string id, Profile* profile, bool without_history = false) {
    if (profile->IsOffTheRecord()) { Reply(id, true, base::Value()); return; }
    history_saves_.emplace(id, 0);
    auto* service = ClosedService(profile);
    if (!service) {
      ClosedHistorySaved(id, false);
      return;
    }
    if (without_history && service->entries().empty()) history_optional_.insert(id);
    // History flush alone does not acknowledge the surviving open session.
    // Rebuild and flush it on every close, including after filesystem errors,
    // then flush closed history and revalidate mutations before replying.
    RetryClosedSession(id, profile->GetWeakPtr());
    base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
        FROM_HERE, base::BindOnce(&Handler::ClosedHistorySaved,
          weak_factory_.GetWeakPtr(), id, false), base::Seconds(10));
  }
  std::map<std::string, uint64_t> history_saves_;
  std::set<std::string> history_optional_;
  void HistoryCleared(std::string id) { Reply(id, true, base::Value()); }
  void WhatsNewChecked(std::string id, scoped_refptr<net::HttpResponseHeaders> headers) {
    icon_loaders_.erase(id);
    Reply(id, true, base::Value(headers && headers->response_code() == 200));
  }
  void HistoryReady(std::string id, history::QueryResults results) {
    base::ListValue items;
    for (const history::URLResult& result : results) {
      if (!IsFavoritable(result.url())) continue;
      const std::u16string& title = result.title();
      // favicon is null, not fetched: the Island draws its letter fallback.
      items.Append(base::DictValue()
          .Set("url", result.url().spec())
          .Set("title", title.empty() ? result.url().spec() : base::UTF16ToUTF8(title))
          .Set("visitedAt", result.visit_time().InMillisecondsFSinceUnixEpoch())
          .Set("favicon", base::Value()));
    }
    Reply(id, true, base::Value(std::move(items)));
  }
  void AutosaveReady(base::DictValue capture, base::DictValue result) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    owner->space_busy = false;
    if (const auto* error = result.FindString("error")) { owner->space_error = *error; return; }
    NoteSpaceTabCount(owner->browser->GetProfile(), owner->space_name, capture.FindList("tabs")->size());
    owner->space_saved = std::move(capture);
  }
  void SpaceOpenedElsewhere(std::string id, base::DictValue answer) {
    const bool ok = answer.FindBool("ok").value_or(false);
    const auto* detail = answer.FindString("detail");
    Reply(id, ok, ok ? base::Value(true) : base::Value(detail ? *detail : std::string()));
  }
  // Another profile's Space opened or created (spaces_across_profiles.inc):
  // the menu's {ok, action, error, workspaceId}.
  base::OnceCallback<void(base::DictValue)> SpaceElsewhereReply(std::string id) {
    return base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::DictValue result) {
      if (self) self->Reply(id, true, base::Value(std::move(result)));
    }, weak_factory_.GetWeakPtr(), std::move(id));
  }
  void SwitchCommitted(base::DictValue result) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    owner->space_busy = false;
    if (const auto* error = result.FindString("error")) { owner->space_error = *error; return; }
    owner->space_transaction.clear(); owner->space_expected.reset();
  }
  void SpaceSaveTimeout(std::string id, uint64_t generation) {
    if (!space_save_pending_ || generation != space_save_generation_) return;
    space_save_pending_ = false;
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) {
      owner->space_busy = false;
      owner->space_error = "Session metadata save acknowledgement timed out.";
    }
    Reply(id, false, base::Value("Session metadata save acknowledgement timed out."));
  }
  static std::string BeginPreferenceWrite(Profile* profile) {
    static const base::NoDestructor<std::string> epoch(
        base::Uuid::GenerateRandomV4().AsLowercaseString());
    static uint64_t sequence = 0;
    CHECK(sequence < std::numeric_limits<uint64_t>::max());
    std::string marker = *epoch + ":" + base::NumberToString(++sequence);
    profile->GetPrefs()->SetString("blanc.prototype.preference_write", marker);
    return marker;
  }
  static bool PreferenceWriteReached(base::FilePath path, std::string expected) {
    std::string bytes;
    if (!base::ReadFileToString(path, &bytes)) return false;
    auto prefs = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_CHROMIUM_EXTENSIONS);
    const auto* marker = prefs ? prefs->FindStringByDottedPath(
        "blanc.prototype.preference_write") : nullptr;
    const auto split = expected.find(':');
    if (!marker || split == std::string::npos ||
        !base::StartsWith(*marker, expected.substr(0, split + 1))) return false;
    uint64_t requested = 0, persisted = 0;
    return base::StringToUint64(expected.substr(split + 1), &requested) &&
        base::StringToUint64(marker->substr(split + 1), &persisted) &&
        persisted >= requested;
  }
  void SpacePreferencesCommitted(std::string id, std::string name,
      base::DictValue captured, base::DictValue disk_capture,
      base::WeakPtr<BrowserWindowInterface> expected_browser,
      std::string identity, uint64_t generation, std::string write_marker) {
    if (!space_save_pending_ || generation != space_save_generation_ ||
        !expected_browser) return;
    // Require this attempt's marker, or a later write from this process.
    // A stale readable dictionary cannot prove that this write succeeded.
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&Handler::PreferenceWriteReached,
            expected_browser->GetProfile()->GetPath().AppendASCII("Preferences"),
            std::move(write_marker)),
        base::BindOnce(&Handler::SpaceProfileAcknowledged,
            weak_factory_.GetWeakPtr(), id, name, std::move(captured),
            std::move(disk_capture), expected_browser, identity, generation));
  }
  void SpaceSaveAcknowledged(std::string id, std::string name,
      base::DictValue captured, base::DictValue disk_capture,
      base::WeakPtr<BrowserWindowInterface> expected_browser,
      std::string identity, uint64_t generation, bool success) {
    if (!space_save_pending_ || generation != space_save_generation_) return;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    if (TakeSpaceMoveFault("session-commit")) success = false;
#endif
    if (!success || !expected_browser) {
      SpaceProfileAcknowledged(id, name, std::move(captured),
          std::move(disk_capture), expected_browser, identity, generation, false);
      return;
    }
    // Session bytes alone are insufficient on the first run: without the
    // Preferences file, ProfileImpl::IsNewProfile suppresses session restore.
    std::string marker = BeginPreferenceWrite(expected_browser->GetProfile());
    expected_browser->GetProfile()->GetPrefs()->CommitPendingWrite(
        base::BindOnce(&Handler::SpacePreferencesCommitted,
            weak_factory_.GetWeakPtr(), id, name, std::move(captured),
            std::move(disk_capture), expected_browser, identity, generation,
            std::move(marker)));
  }
  void SpaceProfileAcknowledged(std::string id, std::string name,
      base::DictValue captured, base::DictValue disk_capture,
      base::WeakPtr<BrowserWindowInterface> expected_browser,
      std::string identity, uint64_t generation, bool success) {
    if (!space_save_pending_ || generation != space_save_generation_) return;
    space_save_pending_ = false;
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    auto current = CaptureNativeSpace(owner->browser);
    if (!success || !expected_browser || owner->browser != expected_browser.get() ||
        WindowIdentity(owner->browser) != identity || !current || *current != captured) {
      owner->space_busy = false;
      owner->space_error = "Session metadata save failed or source changed; tabs unchanged.";
      Reply(id, false, base::Value(owner->space_error));
      return;
    }
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&SpaceDisk, owner->browser->GetProfile()->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
            "previewSpaceOpen", name, std::move(disk_capture)),
        base::BindOnce(&Handler::SpaceReady, weak_factory_.GetWeakPtr(), id,
            "previewSpaceOpen", name, std::move(captured)));
  }
  void InitialWindowPreferencesCommitted(
      base::WeakPtr<BrowserWindowInterface> expected, base::DictValue capture,
      std::string write_marker) {
    if (!expected) return;
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&Handler::PreferenceWriteReached,
            expected->GetProfile()->GetPath().AppendASCII("Preferences"),
            std::move(write_marker)),
        base::BindOnce(&Handler::InitialWindowSaved, weak_factory_.GetWeakPtr(),
            expected, std::move(capture)));
  }
  void InitialWindowSessionSaved(
      base::WeakPtr<BrowserWindowInterface> expected, base::DictValue capture,
      bool success) {
    if (!success || !expected) {
      InitialWindowSaved(expected, std::move(capture), false);
      return;
    }
    // A fresh profile without Preferences is classified as new on restart,
    // even when its session stream contains every acknowledged window.
    std::string marker = BeginPreferenceWrite(expected->GetProfile());
    expected->GetProfile()->GetPrefs()->CommitPendingWrite(base::BindOnce(
        &Handler::InitialWindowPreferencesCommitted, weak_factory_.GetWeakPtr(),
        expected, std::move(capture), std::move(marker)));
  }
  void InitialWindowSaved(base::WeakPtr<BrowserWindowInterface> expected,
      base::DictValue capture, bool success) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!expected || !owner || owner->browser != expected.get()) return;
    const auto current = CaptureNativeSpace(expected.get());
    if (!current || *current != capture) {
      owner->initial_window_save_started = false;
      return;
    }
    owner->initial_window_saved = success;
    owner->initial_window_save_failed = !success;
    if (!success) {
      owner->initial_window_save_started = false;
      owner->initial_window_save_failures =
          std::min(owner->initial_window_save_failures + 1, 6);
      owner->initial_window_retry_at = base::TimeTicks::Now() +
          base::Seconds(std::min(1 << (owner->initial_window_save_failures - 1), 30));
    }
  }
  void MaybeSaveInitialWindow(Owner* owner) {
    auto* browser = owner->browser.get();
    if (owner->initial_window_save_started || owner->initial_window_saved ||
        base::TimeTicks::Now() < owner->initial_window_retry_at ||
        browser->CreatedBySessionRestore() ||
        browser->GetProfile()->IsOffTheRecord() ||
        SessionRestore::IsRestoring(browser->GetProfile())) return;
    auto* model = browser->GetTabStripModel();
    if (!model->count()) return;
    for (int i = 0; i < model->count(); ++i)
      if (model->GetWebContentsAt(i)->IsLoading()) return;
    auto capture = CaptureNativeSpace(browser);
    auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile());
    if (!capture || !service) return;
    // New windows created during restore must not depend on the ordinary
    // 2.5-second save timer. Order their identity after initial navigation and
    // flush the native session stream; never write a parallel session format.
    // Restored owners may not have reached their first host refresh yet.
    // Persist their restored identities in the same flush, otherwise a new
    // window can become durable while its restored neighbours lose ownership.
    for (auto* live : Owner::Live()) {
      if (live->browser->GetProfile() != browser->GetProfile() || IsMiniWindow(live->browser)) continue;
      if (WindowIdentity(live->browser).empty()) return;
    }
    for (auto* live : Owner::Live()) {
      if (live->browser->GetProfile() != browser->GetProfile() || IsMiniWindow(live->browser)) continue;
      service->AddWindowExtraData(live->browser->GetSessionID(), kWindowIdentityKey,
                                  WindowIdentity(live->browser));
      auto* tabs = live->browser->GetTabStripModel();
      for (int i = 0; i < tabs->count(); ++i) {
        auto* tab = tabs->GetWebContentsAt(i);
        service->AddTabExtraData(live->browser->GetSessionID(),
            sessions::SessionTabHelper::IdForTab(tab), kTabIdentityKey,
            TabIdentity(tab));
      }
    }
    // A successful flush of an existing stream does not establish that a new
    // window is tracked. Rebuild from the current native browser collection so
    // acknowledgement covers its window, tabs, groups and split metadata too.
    service->ResetFromCurrentBrowsers(kBlancSessionReset);
    owner->initial_window_save_started = true;
    service->SaveAndFlushSession(base::BindOnce(&Handler::InitialWindowSessionSaved,
        weak_factory_.GetWeakPtr(), browser->GetWeakPtr(), std::move(*capture)));
  }
  void RatioWritten(std::string id, base::WeakPtr<BrowserWindowInterface> browser,
                    int first, int second, std::string key, std::string value, base::FilePath path, bool saved) {
    if (!browser || !saved) {
      if (saved) RetireRatio(path, value, true);
      Reply(id, false, base::Value("Split ratio recovery write failed.")); return; }
    auto* model = browser->GetTabStripModel();
    if (second >= model->count() || RatioIdentity(browser.get(), first, second) != key ||
        !model->GetSplitForTab(first) || model->GetSplitForTab(first) != model->GetSplitForTab(second)) {
      RetireRatio(path, value, true);
      Reply(id, false, base::Value("Split changed during ratio save.")); return;
    }
    double ratio = 0;
    base::StringToDouble(value, &ratio);
    model->UpdateSplitRatio(*model->GetSplitForTab(first), ratio);
    FlushRatioIntent(browser->GetProfile()->GetWeakPtr(),
                     RatioPath(browser->GetProfile(), key), value);
    Reply(id, true, base::Value(true));
  }
  void RecoverRatios(Owner* owner) {
    auto* browser = owner->browser.get();
    if (!browser->CreatedBySessionRestore() || browser->GetProfile()->IsOffTheRecord() ||
        SessionRestore::IsRestoring(browser->GetProfile())) return;
    auto* model = browser->GetTabStripModel();
    for (int i = 0; i + 1 < model->count(); ++i) {
      if (!model->GetSplitForTab(i) || model->GetSplitForTab(i) != model->GetSplitForTab(i + 1) ||
          !model->GetWebContentsAt(i)->GetUserData(kPersistentSplitKey)) continue;
      const auto key = RatioIdentity(browser, i, i + 1);
      if (key.empty() || !owner->ratio_recovery_checked.insert(key).second) continue;
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&ReadRatio, RatioPath(browser->GetProfile(), key)),
          base::BindOnce([](base::WeakPtr<BrowserWindowInterface> browser, int first,
                            std::string key, std::string value) {
            double ratio = 0;
            if (!browser || !base::StringToDouble(value, &ratio) || !std::isfinite(ratio) || ratio < .2 || ratio > .8) return;
            auto* model = browser->GetTabStripModel();
            if (first + 1 >= model->count() || RatioIdentity(browser.get(), first, first + 1) != key ||
                !model->GetSplitForTab(first) || model->GetSplitForTab(first) != model->GetSplitForTab(first + 1)) return;
            model->UpdateSplitRatio(*model->GetSplitForTab(first), ratio);
            FlushRatioIntent(browser->GetProfile()->GetWeakPtr(),
                             RatioPath(browser->GetProfile(), key), value);
          }, browser->GetWeakPtr(), i, key));
    }
  }
  void MaybeRollback(Owner* owner) {
    if (IsMiniWindow(owner->browser)) return;
    auto* profile = owner->browser->GetProfile();
    if (!owner->identity_registered && !profile->IsOffTheRecord()) {
      const auto identity = WindowIdentity(owner->browser);
      if (!identity.empty()) {
        if (auto* service = SessionServiceFactory::GetForProfile(profile)) {
          service->AddWindowExtraData(owner->browser->GetSessionID(), kWindowIdentityKey, identity);
          owner->identity_registered = true;
        }
      }
    }
    MaybeSaveInitialWindow(owner);
    if (profile->IsOffTheRecord() || owner->space_busy || SessionRestore::IsRestoring(profile) || owner->recovery_checked) return;
    // While a crash isn't acknowledged, this window may still be the bare
    // placeholder the crash-restore startup path opened, not what Restore
    // (or Chromium's normal post-crash startup) ends up putting here. Wait:
    // a switch-journal check against that placeholder would wrongly fail to
    // match, run once, and never retry (recovery_checked below).
    if (auto* exit_type = ExitTypeService::GetInstanceForProfile(profile))
      if (exit_type->waiting_for_user_to_ack_crash()) return;
    auto before = CaptureNativeSpace(owner->browser);
    if (!before) return;
    owner->recovery_checked = true;
    owner->space_pending_ids.clear();
    auto* model = owner->browser->GetTabStripModel();
    for (int i=0; i<model->count(); ++i) owner->space_pending_ids.push_back(sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id());
    owner->space_busy = true;
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE, base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "spaceRollback", WindowSpace(owner->browser), base::DictValue()), base::BindOnce(&Handler::SpaceReady, weak_factory_.GetWeakPtr(), "", "spaceRollback", "", std::move(*before)));
  }
  void MaybeAutosave(Owner* owner) {
    if (IsMiniWindow(owner->browser)) return;
    auto* profile = owner->browser->GetProfile();
    if (owner->space_expected) {
      if (owner->space_busy || !owner->space_error.empty()) return;
      // The switch is done: the source was saved before it began, and nothing a
      // page does now can change that. Waiting on tabs, whether a page answering
      // Stay or one closing itself, could leave it pending for good.
      owner->space_busy = true;
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE, base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "spaceCommit", owner->space_transaction, base::DictValue()), base::BindOnce(&Handler::SwitchCommitted, weak_factory_.GetWeakPtr()));
      return;
    }
    if (profile->IsOffTheRecord() || owner->space_name.empty() || owner->space_busy || !owner->space_error.empty()) return;
    for (auto* other : Owner::Live())
      if (other != owner && other->browser->GetProfile() == profile &&
          (other->space_busy || other->space_expected)) return;
    auto capture = CaptureNativeSpace(owner->browser);
    if (!capture) { owner->space_candidate.reset(); return; }
    if (owner->space_saved && *capture == *owner->space_saved) return;
    if (!owner->space_candidate || *capture != *owner->space_candidate) {
      owner->space_candidate = capture->Clone();
      owner->space_candidate_at = base::TimeTicks::Now();
      return;
    }
    if (base::TimeTicks::Now() - owner->space_candidate_at < base::Seconds(1)) return;
    owner->space_busy = true;
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
            "previewSpaceSave", owner->space_name, capture->Clone()),
        base::BindOnce(&Handler::AutosaveReady, weak_factory_.GetWeakPtr(), std::move(*capture)));
  }
  bool SpaceLinkSource(Owner* owner, const std::string& token) {
    auto* page = owner->space_link_source.get();
    auto* frame = owner->space_link_document.AsRenderFrameHostIfValid();
    return page && frame && content::WebContents::FromRenderFrameHost(frame) == page &&
        !token.empty() && token == owner->space_link_token &&
        page->GetBrowserContext() == owner->browser->GetProfile() &&
        owner->browser->GetTabStripModel()->GetIndexOfWebContents(page) >= 0 &&
        !HasInheritedDocumentPolicy(page) && !frame->IsSandboxed(network::mojom::WebSandboxFlags::kAll) &&
        owner->space_link_url.SchemeIsHTTPOrHTTPS() && !owner->space_link_url.has_username() && !owner->space_link_url.has_password();
  }
  void SpaceLinkReply(const std::string& id, const char* error = nullptr) {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) {
      owner->space_busy = false;
      if (!error) { owner->space_link_token.clear(); owner->space_link_source.reset(); }
    }
    Reply(id, true, base::Value(base::DictValue().Set("ok", !error).Set("error", error ? base::Value(error) : base::Value())));
  }
  void SpaceLinkWrite(std::string id, std::string token, std::string name, bool create, base::DictValue found) {
    auto* owner = GetOwner(web_ui()->GetWebContents()); if (!owner) return;
    const auto* prior = found.FindDict("record");
    if (!SpaceLinkSource(owner, token) || (!create && (!prior || !ValidSpace(*prior)))) { SpaceLinkReply(id, "refused"); return; }
    base::DictValue next;
    if (prior) next = prior->Clone();
    else { next.Set("tabs", base::ListValue()); next.Set("groups", base::ListValue()); next.Set("active", 0); }
    auto* rows = next.FindList("tabs");
    if (rows->size() >= 500) { SpaceLinkReply(id, "limit"); return; }
    rows->Append(base::DictValue().Set("url", owner->space_link_url.spec()).Set("pinned", false).Set("group", -1).Set("deferredLink", true));
    if (auto* ids = next.FindList("splitIds")) ids->Append(base::Value());
    if (!ValidSpace(next)) { SpaceLinkReply(id, "refused"); return; }
    if (TakeSpaceMoveFault("write")) { SpaceLinkReply(id, "storage-failed"); return; }
    auto capture = next.Clone();
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&SpaceDisk, owner->browser->GetProfile()->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
            "previewSpaceSave", name, std::move(capture)),
        base::BindOnce(&Handler::SpaceLinkWritten, weak_factory_.GetWeakPtr(), id, token, name,
            std::move(next), prior ? prior->Clone() : base::DictValue()));
  }
  void SpaceLinkWritten(std::string id, std::string token, std::string name,
                        base::DictValue next, base::DictValue prior, base::DictValue written) {
    auto* owner = GetOwner(web_ui()->GetWebContents()); if (!owner) return;
    if (written.FindString("error")) { SpaceLinkReply(id, "storage-failed"); return; }
    auto* profile = owner->browser->GetProfile();
    Owner* holder = nullptr;
    for (auto* other : Owner::Live())
      if (other != owner && other->browser->GetProfile() == profile && other->space_name == name) holder = other;
    auto* hold = SpaceHold::Get(profile);
    auto* resident = hold ? hold->Find(name) : nullptr;
    bool valid = SpaceLinkSource(owner, token);
    if (holder) {
      auto current = CaptureNativeSpace(holder->browser);
      if (!current || *current != prior || holder->space_busy || holder->space_expected) {
        valid = false; if (current) prior = std::move(*current);
      }
    }
    content::WebContents* created = nullptr;
    BrowserWindowInterface* target = nullptr;
    if (valid && (holder || resident)) {
      target = holder ? holder->browser.get() : hold->window();
      created = AddDeferredSpaceLink(target, owner->space_link_url, owner->space_link_title);
      valid = created && !TakeSpaceMoveFault("transfer");
    }
    if (!valid) {
      if (created && target) target->GetTabStripModel()->DetachAndDeleteWebContentsAt(target->GetTabStripModel()->GetIndexOfWebContents(created));
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              prior.empty() ? "spaceForget" : "previewSpaceSave", name, std::move(prior)),
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::DictValue result) {
            if (self) self->SpaceLinkReply(id, result.FindString("error") ? "storage-failed" : "move-failed");
          }, weak_factory_.GetWeakPtr(), id)); return;
    }
    if (holder) {
      // Keep the existing selection and window activation. The new native
      // tab alone starts loading, without an opener or inherited authority.
      holder->space_saved = next.Clone();
      created->GetController().LoadIfNecessary();
    } else if (resident) {
      resident->tabs.push_back(hold->Take(hold->strip(), hold->strip()->GetIndexOfWebContents(created), false));
      resident->record = next.Clone();
    }
    NoteSpaceTabCount(profile, name, next.FindList("tabs")->size());
    SpaceLinkReply(id);
  }
  // Move to Space, the source window's side. Each step finds the tab again by
  // its id: the page may have closed while the disk worked.
  int SpaceMoveIndex(int tab_id) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return -1;
    auto* model = owner->browser->GetTabStripModel();
    for (int i = 0; i < model->count(); ++i)
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == tab_id) return i;
    return -1;
  }
  void SpaceMoveReply(const std::string& id, const char* error, bool recorded = true) {
    auto result = base::DictValue().Set("ok", !error);
    if (error) { result.Set("error", error); result.Set("moved", false); result.Set("recorded", recorded); }
    Reply(id, true, base::Value(std::move(result)));
  }
  // `found` holds the target's current record (none for a new Space).
  void SpaceMoveWrite(std::string id, int tab_id, std::string name, bool create, base::DictValue found) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    if (found.FindString("error")) { SpaceMoveReply(id, "not-found"); return; }
    auto* model = owner->browser->GetTabStripModel();
    const int index = SpaceMoveIndex(tab_id);
    if (!CanMoveTabToSpace(model, index)) { SpaceMoveReply(id, "refused"); return; }
    const auto* base = found.FindDict("record");
    bool replaced = false;
    auto next = SpaceRecordWithTab(create ? nullptr : base, model->GetWebContentsAt(index)->GetLastCommittedURL(), &replaced);
    if (!next) { SpaceMoveReply(id, "refused"); return; }
    if (TakeSpaceMoveFault("write")) { SpaceMoveReply(id, "storage-failed"); return; }
    // What the record goes back to if the move fails after the write: as it
    // was, or for a new Space one Start Page, so the saved Space opens.
    base::DictValue prior = base && !create ? base->Clone() : base::DictValue();
    if (prior.empty()) {
      base::ListValue tabs;
      tabs.Append(base::DictValue().Set("url", "chrome://newtab/").Set("pinned", false).Set("group", -1));
      prior.Set("tabs", std::move(tabs)); prior.Set("groups", base::ListValue()); prior.Set("active", 0);
    }
    const size_t slots = replaced || !base ? 0 : base->FindList("tabs")->size();
    auto copy = next->Clone();
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&SpaceDisk, owner->browser->GetProfile()->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
            "previewSpaceSave", name, std::move(copy)),
        base::BindOnce(&Handler::SpaceMoveWritten, weak_factory_.GetWeakPtr(), id, tab_id, name,
            std::move(*next), std::move(prior), slots));
  }
  void SpaceMoveWritten(std::string id, int tab_id, std::string name, base::DictValue next,
                        base::DictValue prior, size_t slots, base::DictValue written) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    if (written.FindString("error")) { SpaceMoveReply(id, "storage-failed"); return; }
    auto* browser = owner->browser.get();
    auto* profile = browser->GetProfile();
    auto* model = browser->GetTabStripModel();
    const int index = SpaceMoveIndex(tab_id);
    Owner* holder = nullptr;
    for (auto* other : Owner::Live())
      if (other != owner && other->browser->GetProfile() == profile && other->space_name == name) holder = other;
    SpaceHold* hold = holder || index < 0 ? nullptr : SpaceHold::Open(profile, browser->GetWindow()->GetBounds());
    // The tab went, the Space's window began a switch, or a fault: nothing
    // moved, so the record goes back to what the Space really holds. If that
    // write fails too, the record still lists the tab: a duplicate, not a loss.
    if (index < 0 || (holder && (holder->space_busy || holder->space_expected)) || (!holder && !hold) ||
        TakeSpaceMoveFault("transfer") || (!holder && slots == 0 && !hold->RemoveBlankSlot(name))) {
      auto restore = holder ? CaptureNativeSpace(holder->browser) : std::optional(std::move(prior));
      if (!restore || TakeSpaceMoveFault("rewrite")) { SpaceMoveReply(id, "move-failed", false); return; }
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              "previewSpaceSave", name, std::move(*restore)),
          base::BindOnce(&Handler::SpaceMoveRewritten, weak_factory_.GetWeakPtr(), id));
      return;
    }
    // Last, ungrouped, unpinned and in no split: the record's shape for it.
    auto* page = model->GetWebContentsAt(index);
    if (const auto split = model->GetSplitForTab(index)) model->RemoveSplit(*split);
    page->RemoveUserData(kPersistentSplitKey);
    RemovePinnedGroup(model, {model->GetIndexOfWebContents(page)});
    SetPinnedTab(model, model->GetIndexOfWebContents(page), false);
    const int at = model->GetIndexOfWebContents(page);
    if (holder) {
      auto* target = holder->browser->GetTabStripModel();
      target->InsertWebContentsAt(target->count(), model->DetachWebContentsAtForInsertion(at), AddTabTypes::ADD_NONE);
      holder->space_saved = next.Clone();
    } else {
      if (!hold->Find(name)) {
        // A Space open nowhere is set aside to receive the page; its saved
        // tabs keep their slots and load from the record when it opens.
        HeldSpace space{name, {}, {}};
        space.tabs.resize(slots);
        hold->spaces().push_back(std::move(space));
      }
      hold->Find(name)->tabs.push_back(hold->Take(model, at, false));
      hold->Find(name)->record = next.Clone();
      // Out of this window's session: a crash must not restore it here.
      if (auto* session = SessionServiceFactory::GetForProfile(profile))
        session->TabClosed(browser->GetSessionID(), SessionID::FromSerializedValue(hold->Find(name)->tabs.back().id));
      base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
          base::BindOnce(&MakeRoomForSpaces, profile->GetWeakPtr(), std::set<std::string>()));
    }
    NoteSpaceTabCount(profile, name, next.FindList("tabs")->size());
    SpaceMoveReply(id, nullptr);
  }
  void SpaceMoveRewritten(std::string id, base::DictValue result) {
    SpaceMoveReply(id, "move-failed", !result.FindString("error"));
  }
  void SpaceBatchReply(const std::string& id, const char* error, int moved, bool saved, bool recorded = true, int tab_count = 0) {
    if (auto* owner = GetOwner(web_ui()->GetWebContents())) owner->space_busy = false;
    auto result = base::DictValue().Set("ok", !error).Set("movedCount", moved).Set("saved", saved).Set("recorded", recorded).Set("tabCount", tab_count);
    if (error) result.Set("error", error);
    Reply(id, true, base::Value(std::move(result)));
  }
  void SpaceBatchWrite(std::string id, base::ListValue ids, std::string name, bool create, std::string group_id, base::DictValue found) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    if (found.FindString("error")) { SpaceBatchReply(id, "not-found", 0, false); return; }
    const auto rows = SpaceGroupRows(owner->browser->GetTabStripModel(), ids, group_id);
    if (!rows) { SpaceBatchReply(id, "refused", 0, false); return; }
    const auto* base = create ? nullptr : found.FindDict("record");
    auto next = SpaceRecordWithRows(base, *rows);
    if (!next) { SpaceBatchReply(id, "refused", 0, false); return; }
    if (TakeSpaceMoveFault("write")) { SpaceBatchReply(id, "storage-failed", 0, false); return; }
    base::DictValue prior = base ? base->Clone() : base::DictValue();
    if (prior.empty()) {
      prior.Set("tabs", base::ListValue().Append(base::DictValue().Set("url", "chrome://newtab/").Set("pinned", false).Set("group", -1)));
      prior.Set("groups", base::ListValue()); prior.Set("active", 0);
    }
    const bool blank = prior.FindList("tabs")->size() == 1 &&
        *prior.FindList("tabs")->front().GetDict().FindString("url") == "chrome://newtab/";
    const size_t slots = blank ? 0 : prior.FindList("tabs")->size();
    auto copy = next->Clone();
    SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&SpaceDisk, owner->browser->GetProfile()->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
            "previewSpaceSave", name, std::move(copy)),
        base::BindOnce(&Handler::SpaceBatchWritten, weak_factory_.GetWeakPtr(), id, std::move(ids), name,
            rows->Clone(), std::move(*next), std::move(prior), slots, group_id));
  }
  void SpaceBatchWritten(std::string id, base::ListValue ids, std::string name, base::ListValue rows,
                         base::DictValue next, base::DictValue prior, size_t slots, std::string group_id, base::DictValue written) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    if (written.FindString("error")) { SpaceBatchReply(id, "storage-failed", 0, false); return; }
    auto* browser = owner->browser.get();
    auto* profile = browser->GetProfile();
    auto* model = browser->GetTabStripModel();
    Owner* holder = nullptr;
    for (auto* other : Owner::Live())
      if (other != owner && other->browser->GetProfile() == profile && other->space_name == name) holder = other;
    auto fresh = SpaceGroupRows(model, ids, group_id);
    bool failed = !fresh || *fresh != rows ||
        (holder && (holder->space_busy || holder->space_expected));
    if (holder && !failed) {
      auto capture = CaptureNativeSpace(holder->browser);
      failed = !capture || *capture != prior;
    }
    SpaceHold* hold = holder || failed ? nullptr : SpaceHold::Open(profile, browser->GetWindow()->GetBounds());
    failed |= !holder && !hold;
    if (!failed && !holder && slots == 0) failed = !hold->RemoveBlankSlot(name);
    base::ListValue arrived;
    int moved = 0;
    auto* source_active = model->GetActiveWebContents();
    content::WebContents* floor = nullptr;
    content::WebContents* target_blank = nullptr;
    if (holder && slots == 0 && !failed) {
      auto* target = holder->browser->GetTabStripModel();
      int regular = 0;
      for (int i = 0; i < target->count(); ++i) {
        auto* page = target->GetWebContentsAt(i);
        if (blanc::private_tabs::IsPrivateTab(page)) continue;
        ++regular;
        if (IsRegularStartPage(page->GetLastCommittedURL()) || page->GetVisibleURL() == GURL("chrome://newtab/"))
          target_blank = page;
      }
      if (regular != 1) target_blank = nullptr;
    }
    if (!failed) {
      if (!holder && !hold->Find(name)) {
        HeldSpace space{name, {}, {}}; space.tabs.resize(slots);
        hold->spaces().push_back(std::move(space));
      }
      const auto pages = BatchPages(model, ids);
      if (pages.size() == static_cast<size_t>(model->count()))
        floor = chrome::AddAndReturnTabAt(browser, GURL("chrome://newtab/"), -1, false);
      for (const auto& value : rows) {
        const auto& row = value.GetDict();
        const auto& members = *row.FindList("members");
        const int first = SpaceMoveIndex(*members.front().GetDict().FindInt("id"));
        if (first < 0) { failed = true; break; }
        const bool pinned = TabPinned(model, first);
        const auto group = model->GetTabGroupForTab(first);
        std::optional<tab_groups::TabGroupVisualData> group_visual;
        if (group) group_visual = *GroupVisuals(model, *group);
        if (const auto split = model->GetSplitForTab(first)) model->RemoveSplit(*split);
        std::vector<content::WebContents*> transferred;
        for (const auto& member : members) {
          const int at = SpaceMoveIndex(*member.GetDict().FindInt("id"));
          auto* page = model->GetWebContentsAt(at);
          MarkPersistentSplit(browser, page, false);
          RemovePinnedGroup(model, {at});
          SetPinnedTab(model, model->GetIndexOfWebContents(page), false);
          const int index = model->GetIndexOfWebContents(page);
          if (holder) {
            auto* target = holder->browser->GetTabStripModel();
            target->InsertWebContentsAt(target->count(), model->DetachWebContentsAtForInsertion(index), AddTabTypes::ADD_NONE);
          } else hold->Find(name)->tabs.push_back(hold->Take(model, index, false));
          transferred.push_back(page);
          if (members.size() > 1 && transferred.size() == 1 && TakeSpaceMoveFault("transfer-pane")) {
            // A failure between panes returns the first one before rebuilding
            // the source split. No half-split is reported as moved.
            std::unique_ptr<content::WebContents> returned;
            if (holder) {
              auto* target = holder->browser->GetTabStripModel();
              returned = target->DetachWebContentsAtForInsertion(target->GetIndexOfWebContents(page));
            } else {
              auto* space = hold->Find(name);
              returned = hold->Give(space->tabs.back()); space->tabs.pop_back();
            }
            model->InsertWebContentsAt(first, std::move(returned), AddTabTypes::ADD_NONE);
            SetPinnedTab(model, model->GetIndexOfWebContents(page), pinned);
            if (group) {
              auto restored = FindGroup(model, group->ToString());
              if (restored) AddToPinnedGroup(model, {model->GetIndexOfWebContents(page)}, *restored);
              else {
                restored = NewPinnedGroup(model, {model->GetIndexOfWebContents(page)});
                model->ChangeTabGroupVisuals(*restored, *group_visual);
              }
            }
            model->MoveWebContentsAt(model->GetIndexOfWebContents(page), first, false);
            RestoreBatchSplit(browser, row);
            failed = true; break;
          }
        }
        if (failed) break;
        if (holder) {
          if (const auto* landing = row.FindDict("landingGroup")) {
            auto* target = holder->browser->GetTabStripModel();
            std::optional<tab_groups::TabGroupId> destination;
            for (const auto& candidate : GroupsInOrder(target))
              if (base::i18n::ToLower(GroupVisuals(target, candidate)->title()) ==
                  base::i18n::ToLower(base::UTF8ToUTF16(*landing->FindString("name")))) { destination = candidate; break; }
            if (destination) {
              const auto range = target->group_model()->GetTabGroup(*destination)->ListTabs();
              target->MoveGroupTo(*destination, target->count() - static_cast<int>(transferred.size()) - static_cast<int>(range.length()));
            }
            std::vector<int> indices;
            for (auto* page : transferred) indices.push_back(target->GetIndexOfWebContents(page));
            if (destination) AddToPinnedGroup(target, indices, *destination);
            else {
              destination = NewPinnedGroup(target, indices);
              target->ChangeTabGroupVisuals(*destination, tab_groups::TabGroupVisualData(
                  base::UTF8ToUTF16(*landing->FindString("name")),
                  static_cast<tab_groups::TabGroupColorId>(*landing->FindInt("color")), *landing->FindBool("collapsed")));
            }
          }
          RestoreBatchSplit(holder->browser, row);
          if (target_blank) {
            auto* target = holder->browser->GetTabStripModel();
            const bool was_active = target->GetActiveWebContents() == target_blank;
            target->DetachAndDeleteWebContentsAt(target->GetIndexOfWebContents(target_blank));
            target_blank = nullptr;
            const int focus = row.FindInt("focused").value_or(0);
            if (was_active) target->ActivateTabAt(target->GetIndexOfWebContents(transferred[focus]));
          }
        } else if (auto* session = SessionServiceFactory::GetForProfile(profile))
          for (auto* page : transferred) session->TabClosed(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(page));
        moved += static_cast<int>(members.size()); arrived.Append(row.Clone());
        // The last row may already have arrived when an operation fails.
        if (TakeSpaceMoveFault("transfer")) { failed = true; break; }
      }
    }
    // The hidden strip carries pages; the checked Space record owns their
    // group identity. Its slots follow exactly the same block reorder.
    if (hold && hold->Find(name)) {
      auto* space = hold->Find(name);
      if (!arrived.empty() && arrived.front().GetDict().FindDict("landingGroup") && slots > 0) {
        const auto* landing = arrived.front().GetDict().FindDict("landingGroup");
        int group = -1;
        const auto* groups = prior.FindList("groups");
        for (size_t i = 0; i < groups->size(); ++i)
          if (base::i18n::ToLower(base::UTF8ToUTF16(*(*groups)[i].GetDict().FindString("name"))) ==
              base::i18n::ToLower(base::UTF8ToUTF16(*landing->FindString("name")))) { group = static_cast<int>(i); break; }
        if (group >= 0) {
          std::vector<HeldTab> ordered;
          for (bool matching : {false, true})
            for (size_t i = 0; i < slots; ++i)
              if ((*(*prior.FindList("tabs"))[i].GetDict().FindInt("group") == group) == matching)
                ordered.push_back(std::move(space->tabs[i]));
          for (size_t i = slots; i < space->tabs.size(); ++i) ordered.push_back(std::move(space->tabs[i]));
          space->tabs = std::move(ordered);
        }
      }
      auto record = SpaceRecordWithRows(&prior, arrived);
      if (record) space->record = std::move(*record);
    }
    const bool complete = arrived.size() == rows.size();
    if (!complete && floor && model->count() > 1)
      model->DetachAndDeleteWebContentsAt(model->GetIndexOfWebContents(floor));
    if (moved == 0) {
      const int active = model->GetIndexOfWebContents(source_active);
      if (active >= 0) model->ActivateTabAt(active);
    }
    if (complete) {
      if (holder) holder->space_saved = next.Clone();
      NoteSpaceTabCount(profile, name, next.FindList("tabs")->size());
      SpaceBatchReply(id, nullptr, moved, true, true, next.FindList("tabs")->size());
    } else {
      auto restore = holder ? CaptureNativeSpace(holder->browser) : SpaceRecordWithRows(&prior, arrived);
      if (!restore || TakeSpaceMoveFault("rewrite")) {
        SpaceBatchReply(id, moved ? "moved-partly" : "move-failed", moved, true, false, next.FindList("tabs")->size()); return;
      }
      const int count = restore->FindList("tabs")->size();
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              "previewSpaceSave", name, std::move(*restore)),
          base::BindOnce(&Handler::SpaceBatchRewritten, weak_factory_.GetWeakPtr(), id, name, moved, count, static_cast<int>(next.FindList("tabs")->size())));
      return;
    }
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
        base::BindOnce(&MakeRoomForSpaces, profile->GetWeakPtr(), std::set<std::string>()));
  }
  void SpaceBatchRewritten(std::string id, std::string name, int moved, int count, int written_count, base::DictValue result) {
    const bool saved = !result.FindString("error");
    if (saved) if (auto* owner = GetOwner(web_ui()->GetWebContents())) NoteSpaceTabCount(owner->browser->GetProfile(), name, count);
    SpaceBatchReply(id, moved ? "moved-partly" : "move-failed", moved, true, saved, saved ? count : written_count);
  }
  void SpaceStored(std::string id, base::DictValue result) {
    const auto* error = result.FindString("error");
    Reply(id, !error, error ? base::Value(*error) : base::Value(true));
  }
  void SpaceReady(std::string id, std::string method, std::string name,
                  base::DictValue before, base::DictValue result) {
    auto* owner = GetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    owner->space_busy = false;
    if (const auto* error = result.FindString("error")) {
      owner->space_error = *error;
      if (!id.empty()) Reply(id, false, base::Value(*error)); return;
    }
    auto* browser = owner->browser.get();
    if (result.FindBool("none").value_or(false)) {
      if (method == "spaceRollback") SetWindowSpace(browser, "");
      return;
    }
    if (const auto* resume = result.FindString("resume")) {
      // Bind only this restored window's durable identity, after switch-journal
      // recovery. Never infer ownership from URLs or replace restored page state.
      const auto* items = browser->GetProfile()->GetPrefs()->GetDict(kSpacesMetaPref).FindDict("items");
      const auto* order = browser->GetProfile()->GetPrefs()->GetDict(kSpacesMetaPref).FindList("order");
      if (WindowSpace(browser) != *resume || !items || !items->contains(*resume) || !order ||
          !std::ranges::any_of(*order, [&](const auto& v) {return v.is_string() && v.GetString() == *resume;})) {
        SetWindowSpace(browser, ""); return;
      }
      for (auto* other : Owner::Live()) if (other != owner && other->browser->GetProfile() == browser->GetProfile() &&
          (other->space_name == *resume || WindowSpace(other->browser) == *resume)) {
        owner->space_error = "Restored Space ownership is ambiguous; tabs unchanged."; return;
      }
      auto capture = CaptureNativeSpace(browser);
      if (!capture) {owner->recovery_checked = false; return;}
      owner->space_name = *resume;
      SetWindowSpace(browser, *resume);
      owner->space_saved = std::move(*capture);
      owner->space_error.clear();
      return;
    }
    if (method == "previewSpaceList" || method == "previewSpaceRecover") {
      if (method == "previewSpaceRecover") {
        for (auto* live : Owner::Live()) if (live->browser->GetProfile() == browser->GetProfile()) {
          live->space_name.clear(); SetWindowSpace(live->browser, ""); live->space_saved.reset(); live->space_candidate.reset(); live->space_error.clear();
        }
      }
      Reply(id, true, base::Value(std::move(result))); return;
    }
    if (method == "spaceRollback") {
      auto* tabs = before.FindList("tabs");
      int windows = 0;
      for (auto* live : Owner::Live()) if (live->browser->GetProfile() == browser->GetProfile()) ++windows;
      const auto* source_window = result.FindString("source_window");
      if (source_window && !source_window->empty()) {
        int matches = 0;
        for (auto* live : Owner::Live()) if (live->browser->GetProfile() == browser->GetProfile() && WindowIdentity(live->browser) == *source_window) ++matches;
        if (matches != 1 || WindowIdentity(browser) != *source_window || SessionRestore::IsRestoring(browser->GetProfile())) {
          owner->space_error = "Interrupted switch retained: no unique matching window identity."; return;
        }
      } else if (windows != 1 || !tabs || tabs->size() != 1 || *(*tabs)[0].GetDict().FindString("url") != "chrome://newtab/" || browser->CreatedBySessionRestore() || SessionRestore::IsRestoring(browser->GetProfile())) {
        owner->space_error = "Interrupted switch retained: startup window ownership is ambiguous."; return;
      }
      name = *result.FindString("source_name");
    }
    std::vector<int> live_ids;
    for (int i = 0; i < browser->GetTabStripModel()->count(); ++i)
      live_ids.push_back(sessions::SessionTabHelper::IdForTab(browser->GetTabStripModel()->GetWebContentsAt(i)).id());
    auto current = CaptureNativeSpace(browser);
    // A switch refused here wrote its journal and changes nothing, so the journal
    // goes too, or it would stop every Space save in the profile.
    auto refuse = [&](const char* why) {
      if (method == "previewSpaceOpen")
        if (const auto* transaction = result.FindString("transaction"))
          SpaceRunner()->PostTask(FROM_HERE, base::BindOnce(base::IgnoreResult(&SpaceDisk),
              browser->GetProfile()->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              "spaceCommit", *transaction, base::DictValue()));
      Reply(id, false, base::Value(why));
    };
    if (!current || *current != before || live_ids != owner->space_pending_ids) {
      refuse("Window changed during disk operation; tabs unchanged."); return;
    }
    for (auto* other : Owner::Live()) {
      if (other != owner && other->browser->GetProfile() == browser->GetProfile() && other->space_name == name) {
        refuse("Space belongs to another window."); return;
      }
    }
    if (method == "previewSpaceSave") {
      NoteChecklistTask(browser->GetProfile(), "space");
      owner->space_error.clear();
      owner->space_name = name;
      SetWindowSpace(browser, name);
      owner->unbound_space.clear();
      NoteSpaceTabCount(browser->GetProfile(), name, before.FindList("tabs")->size());
      owner->space_saved = std::move(before);
      Reply(id, true, base::Value(std::move(result))); return;
    }
    const auto* record = result.FindDict("record");
    if (!record || !ValidSpace(*record)) { refuse("Invalid saved space."); return; }
    // The guard ran before the saves: a page may have started capturing since,
    // and in the hold no one could see that or stop it.
    if (method == "previewSpaceOpen")
      for (int i = 0; i < browser->GetTabStripModel()->count(); ++i)
        if (TabIsCapturing(browser->GetTabStripModel()->GetWebContentsAt(i))) {
          refuse("A page started capturing; tabs unchanged."); return;
        }
    // SessionRestore already reconstructed these exact source tabs, including
    // Chromium-owned page state. Reopening their URLs would discard form and
    // scroll state. Preserve only a complete matching restored window, after
    // the UUID, restore-in-progress and live-tab guards above have succeeded.
    if (method == "spaceRollback" && browser->CreatedBySessionRestore() &&
        !result.FindList("source_tabs") && *current == *record) {
      owner->space_name = name;
      SetWindowSpace(browser, name);
      owner->space_saved = record->Clone();
      owner->space_expected = record->Clone();
      owner->space_transaction = *result.FindString("transaction");
      owner->space_error.clear();
      return;
    }
    auto* model = browser->GetTabStripModel();
    std::vector<content::WebContents*> old_tabs, added;
    for (int i = 0; i < model->count(); ++i) old_tabs.push_back(model->GetWebContentsAt(i));
    std::map<std::string, content::WebContents*> survivors;
    const auto* source_ids = method == "spaceRollback" ? result.FindList("source_tabs") : nullptr;
    if (source_ids && browser->CreatedBySessionRestore()) {
      for (auto* tab : old_tabs) {
        if (!survivors.emplace(TabIdentity(tab), tab).second) {
          owner->space_error = "Interrupted switch retained: duplicate tab identity.";
          return;
        }
      }
    }
    // Closed-tab history keeps Chromium's serialized page state. Admit only
    // unique exact identities, never a URL-only history match. Wait for the
    // history read before making any live-window mutation.
    std::map<std::string, const sessions::tab_restore::Tab*> closed_tabs;
    auto* closed = source_ids ? ClosedService(browser->GetProfile()) : nullptr;
    if (closed && !closed->IsLoaded()) {
      owner->recovery_checked = false;
      return;
    }
    if (closed) for (const auto& entry : closed->entries()) {
      if (entry->type != sessions::tab_restore::TAB) continue;
      const auto identity = entry->extra_data.find(kTabIdentityKey);
      if (identity == entry->extra_data.end()) continue;
      if (!std::ranges::any_of(*source_ids, [&](const auto& value) {
            return value.GetString() == identity->second;
          })) continue;
      if (!closed_tabs.emplace(identity->second,
              static_cast<const sessions::tab_restore::Tab*>(entry.get())).second) {
        owner->space_error = "Interrupted switch retained: duplicate closed tab identity.";
        return;
      }
    }
    // A Space set aside comes back live, whatever its pages did meanwhile: a
    // page that navigated keeps its new address, and the next save records it.
    std::vector<std::unique_ptr<content::WebContents>> held_target;
    if (method == "previewSpaceOpen")
      if (auto* hold = SpaceHold::Get(browser->GetProfile())) held_target = hold->GiveSpace(name);
    size_t source_index = 0;
    for (const auto& item : *record->FindList("tabs")) {
      content::WebContents* retained = nullptr;
      // A page that crashed while held comes back from its record: a tab built
      // now wouldn't notice the crash and would show a blank page.
      if (source_index < held_target.size() && held_target[source_index] &&
          !held_target[source_index]->IsCrashed()) {
        retained = held_target[source_index].get();
        ShowHeldPage(browser, std::move(held_target[source_index]), AddTabTypes::ADD_NONE, false);
      }
      if (source_ids && !survivors.empty()) {
        auto found = survivors.find((*source_ids)[source_index].GetString());
        if (found != survivors.end() &&
            found->second->GetLastCommittedURL() == GURL(*item.GetDict().FindString("url")))
          retained = found->second;
      }
      if (!retained && source_ids && closed) {
        const auto& identity = (*source_ids)[source_index].GetString();
        const auto found = closed_tabs.find(identity);
        if (found != closed_tabs.end()) {
          const auto* saved = found->second;
          if (!saved->group && !saved->saved_group_id &&
              !saved->navigations.empty() &&
              saved->navigations[saved->normalized_navigation_index()].virtual_url() ==
                  GURL(*item.GetDict().FindString("url"))) {
            auto* live = BrowserLiveTabContext::From(browser)->AddRestoredTab(
                *saved, model->count(), false, false, sessions::tab_restore::TAB);
            if (live) {
              for (int i = 0; i < model->count(); ++i) {
                auto* candidate = model->GetWebContentsAt(i);
                if (sessions::SessionTabHelper::IdForTab(candidate) == live->GetSessionID())
                  retained = candidate;
              }
              if (retained) RestoreTabIdentity(retained, saved->extra_data);
            }
          }
        }
      }
      if (retained) added.push_back(retained);
      else {
        auto* created = item.GetDict().FindBool("deferredLink").value_or(false)
            ? AddDeferredSpaceLink(browser, GURL(*item.GetDict().FindString("url")), "")
            : chrome::AddAndReturnTabAt(browser, GURL(*item.GetDict().FindString("url")), -1, true);
        if (!created) {
          for (auto& page : held_target)
            if (page) ShowHeldPage(browser, std::move(page), AddTabTypes::ADD_NONE, false);
          owner->space_error = "Switch staging failed; recovery journal retained.";
          if (!id.empty()) Reply(id, false, base::Value(owner->space_error));
          return;
        }
        added.push_back(created);
      }
      if (const auto* shared = record->FindDict("sharedCapture")) {
        const auto* locals = shared->FindList("localIds");
        if (!retained && locals && source_index < locals->size() && (*locals)[source_index].is_string() &&
            base::Uuid::ParseLowercase((*locals)[source_index].GetString()).is_valid())
          RestoreTabIdentity(added.back(), {{kTabIdentityKey, (*locals)[source_index].GetString()}});
        const auto* metadata = shared->FindList("meta");
        if (metadata && source_index < metadata->size() && (*metadata)[source_index].is_dict())
          if (const auto* title = (*metadata)[source_index].GetDict().FindString("customTitle")) RenameTab(browser, added.back(), *title);
      }
      if (!retained) if (const auto* home = item.GetDict().FindString("pinnedHomeUrl")) SetPinnedHome(added.back(), *home);
      if (!retained || SharedTabId(added.back()).empty()) {
        const auto* shared_id = item.GetDict().FindString("sharedId");
        if (shared_id) SetSharedTabId(browser, added.back(), *shared_id);
        else if (const auto* shared = record->FindDict("sharedCapture")) {
          const auto* ids = shared->FindList("tabIds");
          if (ids && source_index < ids->size() && (*ids)[source_index].is_string())
            SetSharedTabId(browser, added.back(), (*ids)[source_index].GetString());
        }
      }
      if (!retained) if (const auto* replay = item.GetDict().FindString("sharedColdNavigation"); replay && replay->size() <= 4096)
        SetSharedColdNavigationToken(added.back(), *replay);
      if (item.GetDict().FindBool("inheritsDocumentPolicy").value_or(false)) {
        blanc::quiet::MediaHistory::Get(added.back())->MarkInheritedPolicy();
        SaveInheritedSandbox(added.back());
      }
      ++source_index;
    }
    // More live pages than the record knows stay, at the end, for the next save.
    for (size_t i = source_index; i < held_target.size(); ++i)
      if (held_target[i] && !held_target[i]->IsCrashed())
        ShowHeldPage(browser, std::move(held_target[i]), AddTabTypes::ADD_NONE, false);
    std::vector<int> regroup;
    for (auto* tab : added) regroup.push_back(model->GetIndexOfWebContents(tab));
    std::set<split_tabs::SplitTabId> old_splits;
    for (int index : regroup) if (auto split = model->GetSplitForTab(index)) old_splits.insert(*split);
    for (const auto& split : old_splits) model->RemoveSplit(split);
    owner->glance_main = owner->glance_reference = -1;
    RemovePinnedGroup(model, regroup);
    for (auto* tab : added) SetPinnedTab(model, model->GetIndexOfWebContents(tab), false);
    // The Space being left keeps running, set aside, in saved order. Tabs in no
    // Space close as before. Groups and splits come back from the saved record.
    // Select the page the Space left off on first: otherwise removing the active
    // old tab selects its neighbour, which would wake a quiet page.
    if (!added.empty())
      model->ActivateTabAt(model->GetIndexOfWebContents(added[*record->FindInt("active")]));
    const bool keep_old = method == "previewSpaceOpen" && !owner->space_name.empty() &&
        owner->space_name != "__scratch__";
    SpaceHold* hold = keep_old ? SpaceHold::Open(browser->GetProfile(), browser->GetWindow()->GetBounds()) : nullptr;
    HeldSpace aside{owner->space_name, {}, before.Clone()};
    auto* session = SessionServiceFactory::GetForProfile(browser->GetProfile());
    for (auto* tab : old_tabs) {
      if (std::ranges::contains(added, tab)) continue;
      const int index = model->GetIndexOfWebContents(tab);
      if (index < 0) continue;
      // A private page is never set aside, and the switch's decision covered it,
      // so it closes without asking again.
      if (blanc::private_tabs::IsPrivateTab(tab)) { model->DetachAndDeleteWebContentsAt(index); continue; }
      if (!hold) { model->CloseWebContentsAt(index, TabCloseTypes::CLOSE_CREATE_HISTORICAL_TAB); continue; }
      const bool pinned = TabPinned(model, index);
      if (const auto split = model->GetSplitForTab(index)) model->RemoveSplit(*split);
      RemovePinnedGroup(model, {model->GetIndexOfWebContents(tab)});
      SetPinnedTab(model, model->GetIndexOfWebContents(tab), false);
      aside.tabs.push_back(hold->Take(model, model->GetIndexOfWebContents(tab), pinned));
      // Out of this window's session: a crash must not restore it beside the
      // Space now showing here.
      if (session) session->TabClosed(browser->GetSessionID(), SessionID::FromSerializedValue(aside.tabs.back().id));
    }
    if (hold && !aside.tabs.empty()) {
      hold->Drop(aside.name);
      hold->spaces().push_back(std::move(aside));
      base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
          base::BindOnce(&MakeRoomForSpaces, browser->GetProfile()->GetWeakPtr(), std::set<std::string>()));
    }
    // Closing an old tab can finish asynchronously. Its pinned slot still
    // constrains absolute indices, so establish desired relative order at the
    // unpinned end before assigning saved pins/groups. Completion waits for the
    // exact final capture and IDs after pending old tabs actually disappear.
    for (auto* tab : added)
      model->MoveWebContentsAt(model->GetIndexOfWebContents(tab), model->count() - 1, false);
    const auto& tabs = *record->FindList("tabs");
    for (size_t i = 0; i < added.size(); ++i)
      if (*tabs[i].GetDict().FindBool("pinned") && *tabs[i].GetDict().FindInt("group") < 0)
        SetPinnedTab(model, model->GetIndexOfWebContents(added[i]), true);
    const auto& groups = *record->FindList("groups");
    std::map<size_t, tab_groups::TabGroupId> restored_groups;
    for (size_t i = 0; i < groups.size(); ++i) {
      std::vector<int> indices;
      for (size_t j = 0; j < added.size(); ++j)
        if (tabs[j].GetDict().FindInt("group") == static_cast<int>(i)) indices.push_back(model->GetIndexOfWebContents(added[j]));
      if (indices.empty()) continue;
      auto group = NewPinnedGroup(model, indices);
      restored_groups.emplace(i, group);
      const auto& data = groups[i].GetDict();
      if (const auto* shared = data.FindString("sharedId")) SetWindowSharedGroup(browser, group.ToString(), *shared);
      model->ChangeTabGroupVisuals(group, tab_groups::TabGroupVisualData(
          base::UTF8ToUTF16(*data.FindString("name")),
          static_cast<tab_groups::TabGroupColorId>(*data.FindInt("color")), *data.FindBool("collapsed")));
    }
    // Grouped pins are metadata, applied after grouping so rebuilding a Space
    // never moves them through the native prefix or changes saved row order.
    for (size_t i = 0; i < added.size(); ++i)
      if (*tabs[i].GetDict().FindBool("pinned") && *tabs[i].GetDict().FindInt("group") >= 0)
        SetPinnedTab(model, model->GetIndexOfWebContents(added[i]), true);
    if (const auto* splits = record->FindList("splits"); splits && !splits->empty()) {
      const auto& ids = *record->FindList("splitIds");
      for (const auto& value : *splits) {
        const auto& saved = value.GetDict();
        std::vector<int> members;
        for (size_t i = 0; i < ids.size(); ++i)
          if (ids[i].is_string() && ids[i].GetString() == *saved.FindString("id")) members.push_back(model->GetIndexOfWebContents(added[i]));
        const double ratio = saved.FindDict("layout")->FindList("widths")->front().GetDouble();
        model->AddToNewSplit(members, split_tabs::SplitTabVisualData(split_tabs::SplitTabLayout::kSideBySide, ratio), split_tabs::SplitTabCreatedSource::kToolbarButton);
        for (size_t i = 0; i < members.size(); ++i) MarkPersistentSplit(browser, model->GetWebContentsAt(members[i]), true, static_cast<int>(i) == *saved.FindInt("focusedIndex"));
      }
    }
    model->ActivateTabAt(model->GetIndexOfWebContents(added[*record->FindInt("active")]));
    // Selecting/closing staging tabs can expand groups. Apply saved visuals
    // after the final selection, just as Recently Closed restoration does.
    for (const auto& [i, group] : restored_groups) {
      const auto& data = groups[i].GetDict();
      model->ChangeTabGroupVisuals(group, tab_groups::TabGroupVisualData(
          base::UTF8ToUTF16(*data.FindString("name")),
          static_cast<tab_groups::TabGroupColorId>(*data.FindInt("color")), *data.FindBool("collapsed")));
    }
    owner->space_name = name;
    SetWindowSpace(browser, name);
    owner->space_saved = record->Clone();
    owner->space_expected = record->Clone();
    owner->space_transaction = *result.FindString("transaction");
    owner->space_error.clear();
    if (!id.empty()) Reply(id, true, base::Value(true));
  }

  void Handle(const base::ListValue& message) {
    if (message.size() != 3 || !message[0].is_string() ||
        !message[1].is_string() || !message[2].is_list()) {
      return;
    }
    AllowJavascript();
    const std::string id = message[0].GetString();
    auto reply = [&](bool success, base::Value result) {
      Reply(id, success, std::move(result));
    };
    auto* contents = web_ui()->GetWebContents();
    auto* owner = GetOwner(contents);
    if (!IsIslandHost()) {
      web_ui()->CallJavascriptFunctionUnsafe("blancPrototypeReply", message[0],
          base::Value(false), base::Value("This bridge belongs to the native Island only."));
      return;
    }
    auto* browser = owner->browser.get();
    auto* model = browser->GetTabStripModel();
    auto* profile = browser->GetProfile();
    const std::string& method = message[1].GetString();
    const base::ListValue& args = message[2].GetList();
#if BUILDFLAG(IS_LINUX)
    if (method == "observeWindowButtons" && args.empty()) {
      owner->window_buttons_changed = base::BindRepeating(
          &Handler::SendWindowButtons, weak_factory_.GetWeakPtr());
      last_window_buttons_.reset();
      SendWindowButtons();
      reply(true, base::Value());
      return;
    }
#endif
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    if (method == "sessionWindows" && args.empty()) {
      auto* service = SessionServiceFactory::GetForProfile(profile);
      if (!service) {
        reply(false, base::Value("Session service unavailable."));
        return;
      }
      // Checkpoint the real session, including pending extra-data writes,
      // so tests can inspect persistence without quitting the process.
      service->MoveCurrentSessionToLastSession();
      service->GetLastSession(base::BindOnce(&Handler::TestSessionWindowsRead,
          weak_factory_.GetWeakPtr(), id));
      return;
    }
#endif
    if (method == "firstLaunchImport" && args.empty()) {
      // Every regular window gets an Island. Only one probes the source.
      static bool checked = false;
      // An import that restarted Blanc finishes here: its windows open, and
      // Settings shows its result.
      if (!checked && profile->IsRegularProfile() && HasImportSummary()) {
        checked = true;
        ResumeImportAfterRestart();
        PendingImportAction() = blanc::browser_api::ImportLaunchAction::kStart;
        FirstLaunchImportOver() = true;
        TabHandoff::Get()->ImportSheetShown(browser->GetSessionID().id());
        reply(true, base::Value(true));
        return;
      }
      // Skip even the filesystem/process probe on an ineligible launch.
      if (checked || !profile->IsRegularProfile() ||
          !blanc::browser_api::ShouldProbeImportSource(ReplacementImportEnabled(), ReadImportLaunchState())) {
        reply(true, base::Value(false));
        return;
      }
      checked = true;
      ProbeImportSource(base::BindOnce([](base::WeakPtr<Handler> self, std::string id, int session_id,
                                          ImportSourceState source) {
        using Action = blanc::browser_api::ImportLaunchAction;
        auto action = blanc::browser_api::DecideFirstLaunchImport(
            ReplacementImportEnabled(), ReadImportLaunchState(), !source.path.empty(), source.running);
        if (action == Action::kRecordNoSource) SetImportLaunchState("no-source");
        const bool show = action == Action::kStart || action == Action::kAskToQuit;
        if (show) {
          SetImportLaunchState("pending");
          PendingImportAction() = action;
        }
        // A link that arrived meanwhile waits for the sheet to close, or
        // begins now if there is none.
        if (show && self) {
          TabHandoff::Get()->ImportSheetShown(session_id);
        } else {
          FirstLaunchImportOver() = true;
          TabHandoff::Get()->ImportSettled();
        }
        if (self) self->Reply(id, true, base::Value(show));
      }, weak_factory_.GetWeakPtr(), id, browser->GetSessionID().id()));
      return;
    }
    if (base::StartsWith(method, "import")) {
      if (!tab_importer_) tab_importer_ = std::make_unique<TabImporter>(browser);
      tab_importer_->Handle(method, args, base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::Value result) {
        if (self) self->Reply(id, true, std::move(result));
      }, weak_factory_.GetWeakPtr(), id)); return;
    }
    if (method == "syncSurface" && args.size() == 2 && args[0].is_string() && args[1].is_list()) {
      const auto& operation = args[0].GetString();
      const auto& values = args[1].GetList();
      const bool read = values.empty() && (operation == "listRemoteDevices" ||
          operation == "listSendTargets" || operation == "listSentToThisDevice" || operation == "refreshSession" ||
          operation == "listClosedFromSync");
      const bool rename = operation == "renameRemoteDevice" && values.size() == 2 &&
          values[0].is_string() && values[1].is_string() && values[1].GetString().size() <= 256;
      const bool hide = (operation == "hideSentItem" || operation == "hideClosedFromSync") &&
          values.size() == 1 && values[0].is_string() && values[0].GetString().size() <= 128;
      const bool clear = operation == "clearClosedFromSync" && values.empty();
      auto* service = blanc::DesktopSyncService::ForProfile(profile);
      if (!service || !(read || rename || hide || clear)) {
        reply(true, read ? base::Value(base::ListValue()) : base::Value(false)); return;
      }
      const std::string target = operation == "listClosedFromSync" ? "desktop.closed.inbox" :
          operation == "hideClosedFromSync" ? "desktop.closed.hide" :
          operation == "clearClosedFromSync" ? "desktop.closed.clear" : "sync." + operation;
      service->Call(target, base::WriteJson(values).value_or("[]"), base::BindOnce(
          [](base::WeakPtr<Handler> self, std::string id, bool ok, const std::string& json) {
            if (!self) return;
            auto value = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC) : std::nullopt;
            self->Reply(id, value.has_value(), value ? std::move(*value) : base::Value("Sync unavailable"));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (method == "sendTabToDevice" && args.size() == 2 && args[0].is_int() && args[1].is_string()) {
      content::WebContents* tab = nullptr;
      for (int i = 0; i < model->count(); ++i)
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == args[0].GetInt()) tab = model->GetWebContentsAt(i);
      auto* service = blanc::DesktopSyncService::ForProfile(profile);
      if (!service || !tab || tab->GetBrowserContext()->IsOffTheRecord() || HasInheritedSandbox(tab) ||
          HasInheritedDocumentPolicy(tab) ||
          tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll) ||
          !tab->GetLastCommittedURL().SchemeIsHTTPOrHTTPS()) {
        reply(true, base::Value(base::DictValue().Set("status", "invalid"))); return;
      }
      auto payload = base::ListValue().Append(base::DictValue().Set("url", tab->GetLastCommittedURL().spec())
          .Set("title", CustomTabName(tab).empty() ? base::UTF16ToUTF8(tab->GetTitle()) : CustomTabName(tab))
          .Set("to", args[1].GetString()));
      service->Call("sync.sendTab", base::WriteJson(payload).value_or("[]"), base::BindOnce(
          [](base::WeakPtr<Handler> self, std::string id, bool ok, const std::string& json) {
            if (!self) return;
            auto value = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
            self->Reply(id, true, base::Value(value ? std::move(*value) : base::DictValue().Set("status", "failed")));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (method == "storeIcon" && args.size() == 1 && args[0].is_string()) {
      const GURL url(args[0].GetString());
      if (!url.is_valid() || !url.SchemeIs("https") || url.host() != "lh3.googleusercontent.com" ||
          url.has_username() || url.has_password() || url.has_port() || url.has_query() || url.has_ref() ||
          url.spec().size() > 2048 || icon_loaders_.size() >= 6 || icon_loaders_.contains(id)) {
        reply(false, base::Value("Icon unavailable."));
        return;
      }
      auto request = std::make_unique<network::ResourceRequest>();
      request->url = url;
      request->credentials_mode = network::mojom::CredentialsMode::kOmit;
      request->redirect_mode = network::mojom::RedirectMode::kError;
      auto loader = network::SimpleURLLoader::Create(std::move(request),
          net::DefineNetworkTrafficAnnotation("blanc_store_icon", R"(
            semantics { sender: "Blanc extension search" description: "Loads public extension icons for search results."
              trigger: "User searches for extensions." data: "Public icon URL; no cookies or credentials."
              destination: GOOGLE_OWNED_SERVICE }
            policy { cookies_allowed: NO setting: "Only used for user initiated extension search."
              policy_exception_justification: "Prototype extension discovery." })"));
      loader->SetTimeoutDuration(base::Seconds(6));
      auto* pending = loader.get();
      icon_loaders_[id] = std::move(loader);
      pending->DownloadToString(profile->GetDefaultStoragePartition()->GetURLLoaderFactoryForBrowserProcess().get(),
          base::BindOnce(&Handler::StoreIcon, weak_factory_.GetWeakPtr(), id), 256 * 1024);
      return;
    }
    // The Dock icon (F17), as shipping draws it: the bundle icon live, every
    // other colorway as a Light or Dark image that host.js asks for again when
    // the appearance changes. Blanc Beta hands the Dock an image for every
    // colorway, its bundle icon Sunrise Gold included, from Icon Composer's own
    // renders (blanc/branding/beta/dock): a named stack handed to the Dock
    // stays drawn in Light, and the Dock's bundle icon for an app updated in
    // place can stay the old version's. Clear and Tinted take the bundle
    // icon. Elsewhere, and before macOS 26, the Dock takes shipping's flat images, its
    // development-build path: the other channels' bundle icon is Sunrise
    // Dark, kept for Dock testing, so Sunrise there takes its flat Light or
    // Dark image like the rest.
    // The strip's menu button: Chromium's own app menu, opening downward
    // from the point the strip gives (the button's bottom-left corner, in the
    // Island view's coordinates). Built as WebUIAppMenuControl::RunMenu
    // builds it. The reply comes when the menu closes, as shipping's does,
    // so the button stays marked open meanwhile.
    if (method == "openMainMenu" && args.size() == 2 && args[0].is_int() && args[1].is_int()) {
      auto* browser_view = BrowserView::GetBrowserViewForBrowser(browser);
      auto* island = browser_view ? IslandViewIn(browser_view) : nullptr;
      auto* toolbar = browser_view ? browser_view->toolbar() : nullptr;
      if (!island || !toolbar) { reply(true, base::Value(false)); return; }
      if (owner->main_menu && owner->main_menu->IsShowing()) {
        owner->main_menu->CloseMenu();
        reply(true, base::Value(false)); return;
      }
      owner->main_menu.reset();
      owner->main_menu_model = std::make_unique<AppMenuModel>(toolbar, browser,
          toolbar->app_menu_icon_controller(), AppMenuModel::GetAlertItemForRunningTutorial(browser));
      owner->main_menu_model->Init();
      owner->main_menu = std::make_unique<AppMenu>(browser, owner->main_menu_model.get(),
          views::MenuRunner::HAS_MNEMONICS,
          base::BindRepeating([](base::WeakPtr<Handler> self, base::WeakPtr<Owner> owner, std::string id, bool* replied) {
            if (*replied) return;
            *replied = true;
            if (self) self->Reply(id, true, base::Value(true));
            // The menu is still on the stack here; drop it on the next turn.
            base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
                base::BindOnce([](base::WeakPtr<Owner> owner) {
                  if (owner && owner->main_menu && !owner->main_menu->IsShowing()) owner->DropMainMenu();
                }, owner));
          }, weak_factory_.GetWeakPtr(), owner->GetWeakPtr(), id, base::Owned(new bool(false))));
      const gfx::Rect anchor(island->GetBoundsInScreen().origin() +
          gfx::Vector2d(args[0].GetInt(), args[1].GetInt()), gfx::Size());
      owner->main_menu->RunMenu(island->GetWidget(), anchor, ui::mojom::MenuSourceType::kMouse,
          views::MenuAnchorPosition::kTopLeft);
      return;
    }
    // The window commands the strip's own buttons and its double-click call
    // where the Island draws window controls (browser_api.mojom, Window).
    if ((method == "minimizeWindow" || method == "maximizeWindow" || method == "closeWindow") && args.empty()) {
      auto* browser_view = BrowserView::GetBrowserViewForBrowser(browser);
      auto* widget = browser_view ? browser_view->GetWidget() : nullptr;
      if (!widget) { reply(true, base::Value(false)); return; }
      if (method == "minimizeWindow") widget->Minimize();
      else if (method == "maximizeWindow") widget->IsMaximized() ? widget->Restore() : widget->Maximize();
      else chrome::ExecuteCommand(browser, IDC_CLOSE_WINDOW);
      reply(true, base::Value(true)); return;
    }
    if (method == "applyAppIcon" && args.size() == 2 && args[0].is_string() && args[1].is_bool()) {
#if BUILDFLAG(IS_MAC)
      static bool replaced = false;
      const std::string& icon = args[0].GetString();
      const bool dark = args[1].GetBool();
#if BUILDFLAG(BLANC_MAC_PACKAGED)
      const char* stack = icon == "ink" ? "Ink"
          : icon == "blanc-2" ? "Blanc2"
          : icon == "blanc-2-cream" ? "Blanc2Cream"
          : icon == "sunrise" ? "Icon"
          : icon == "sunrise-dark" ? "SunriseDark" : nullptr;
      if (stack && blanc::SetDockIconFromBundle(std::string(stack) + (dark ? "-dark" : "-light"))) {
        replaced = true;
        reply(true, base::Value());
        return;
      }
#endif
      std::string file;
      if (icon == "ink") file = dark ? "pages/icon-ink.png" : "pages/icon-ink-light.png";
      else if (icon == "blanc-2") file = "pages/icon-blanc-2.png";
      else if (icon == "blanc-2-cream") file = dark ? "pages/icon-blanc-2.png" : "pages/icon-blanc-2-cream.png";
      else if (icon == "sunrise") file = dark ? "pages/icon-sunrise-dark.png" : "pages/icon-sunrise-white.png";
      else if (icon == "sunrise-dark") file = "pages/icon-sunrise-dark.png";
      const auto bytes = file.empty() ? nullptr : blanc::island_resources::Find(file);
      if (bytes) {
        blanc::SetDockIcon(base::span(*bytes));
        replaced = true;
      } else if (replaced) {
        blanc::SetDockIcon({});
        replaced = false;
      }
#endif
      reply(true, base::Value());
      return;
    }
    // What's New (F51): once per launch, from the host's first window.
    if (method == "whatsNewLaunch" && args.empty()) {
      TelemetryLaunch();
      static bool asked = false;
      if (asked || BlancReleaseVersion().empty()) { reply(true, base::Value()); return; }
      asked = true;
      base::Value launch = WhatsNewState();
      launch.GetDict().Set("firstRunComplete", !FirstRunPending());
      reply(true, std::move(launch));
      return;
    }
    if (method == "whatsNewSave" && args.size() == 1 && args[0].is_dict()) {
      SaveWhatsNew(args[0].GetDict());
      reply(true, base::Value(true));
      return;
    }
    // whats-new-check.js: a HEAD with no cookies and no redirects; only a 200
    // counts, and any failure is a plain no.
    if (method == "whatsNewCheck" && args.size() == 1 && args[0].is_string()) {
      const GURL url(args[0].GetString());
      if (!IsWhatsNewPage(url) || icon_loaders_.contains(id)) { reply(true, base::Value(false)); return; }
      auto request = std::make_unique<network::ResourceRequest>();
      request->url = url;
      request->method = "HEAD";
      request->credentials_mode = network::mojom::CredentialsMode::kOmit;
      request->redirect_mode = network::mojom::RedirectMode::kError;
      auto loader = network::SimpleURLLoader::Create(std::move(request),
          net::DefineNetworkTrafficAnnotation("blanc_whats_new", R"(
            semantics { sender: "Blanc What's New" description: "Asks whether this release's What's New page exists."
              trigger: "Once per launch for seven days after a feature update." data: "The page's public address; no cookies or credentials."
              destination: OTHER }
            policy { cookies_allowed: NO setting: "Only in release builds, after an update."
              policy_exception_justification: "Shipping behaviour." })"));
      loader->SetTimeoutDuration(base::Seconds(5));
      auto* pending = loader.get();
      icon_loaders_[id] = std::move(loader);
      pending->DownloadHeadersOnly(profile->GetDefaultStoragePartition()->GetURLLoaderFactoryForBrowserProcess().get(),
          base::BindOnce(&Handler::WhatsNewChecked, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (method == "storeSearch" && args.size() == 1 && args[0].is_string()) {
      const auto& query = args[0].GetString();
      if (query.size() < 2 || query.size() > 256) {
        reply(false, base::Value("Enter 2–256 characters to search the Store."));
        return;
      }
      if (store_loader_) Reply(store_callback_, false, base::Value("Search replaced."));
      store_callback_ = id;
      auto request = std::make_unique<network::ResourceRequest>();
      request->url = GURL("https://chromewebstore.google.com/search/" + base::EscapeQueryParamValue(query, false) + "?hl=en");
      request->credentials_mode = network::mojom::CredentialsMode::kOmit;
      request->redirect_mode = network::mojom::RedirectMode::kError;
      const auto annotation = net::DefineNetworkTrafficAnnotation("blanc_store_search", R"(
        semantics {
          sender: "Blanc extension search"
          description: "Retrieves public Chrome Web Store search results for the Island extension picker."
          trigger: "User types at least two characters in extension search."
          data: "The extension search query; no cookies or credentials."
          destination: GOOGLE_OWNED_SERVICE
        }
        policy {
          cookies_allowed: NO
          setting: "Only runs while the user searches for extensions."
          policy_exception_justification: "User initiated prototype extension discovery."
        })");
      store_loader_ = network::SimpleURLLoader::Create(std::move(request), annotation);
      store_loader_->SetTimeoutDuration(base::Seconds(6));
      store_loader_->DownloadToString(
          profile->GetDefaultStoragePartition()->GetURLLoaderFactoryForBrowserProcess().get(),
          base::BindOnce(&Handler::StoreResults, weak_factory_.GetWeakPtr(), id),
          2 * 1024 * 1024);
      return;
    }

    // Spaces' list data (F41): names, colors and order, per profile. Tabs stay
    // in the checked store below, under each Space's id.
    // F59: this window's tabs, most recently shown first (Chromium keeps each
    // tab's last active time), for the host's Ctrl+Tab order.
    if (method == "tabActivationOrder" && args.empty()) {
      std::vector<std::pair<base::TimeTicks, int>> shown;
      for (int index = 0; index < model->count(); ++index) {
        auto* tab = model->GetWebContentsAt(index);
        shown.emplace_back(tab->GetLastActiveTimeTicks(), sessions::SessionTabHelper::IdForTab(tab).id());
      }
      std::stable_sort(shown.begin(), shown.end(),
                       [](const auto& a, const auto& b) { return a.first > b.first; });
      base::ListValue ids;
      for (const auto& entry : shown) ids.Append(entry.second);
      reply(true, base::Value(std::move(ids)));
      return;
    }
    // N20: the tab handoff sheet's three calls. The page gets titles and
    // host names only; the list itself stays here.
    if (method == "tabHandoffGet" && args.empty()) {
      reply(true, base::Value(TabHandoff::Get()->Projection(browser))); return;
    }
    if (method == "protectedMediaDismiss" && args.empty()) {
      DismissProtectedMedia(browser); reply(true, base::Value(true)); return;
    }
    if (method == "protectedMediaInstall" && args.empty()) {
      reply(true, base::Value(InstallProtectedMedia(browser))); return;
    }
    if (method == "protectedMediaCancelInstall" && args.empty()) {
      reply(true, base::Value(CancelProtectedMediaInstall(browser))); return;
    }
    if (method == "protectedMediaOpen" && args.empty()) {
      reply(true, base::Value(OpenProtectedMedia(browser, /*always=*/false))); return;
    }
    if (method == "protectedMediaAlways" && args.empty()) {
      reply(true, base::Value(OpenProtectedMedia(browser, /*always=*/true))); return;
    }
    if (method == "tabHandoffCancel" && args.empty()) {
      TabHandoff::Get()->Cancel(browser); reply(true, base::Value(true)); return;
    }
    if (method == "tabHandoffAccept" && args.size() == 1 && args[0].is_string() &&
        (args[0].GetString() == "current-window" || args[0].GetString() == "new-window")) {
      TabHandoff::Get()->Accept(browser, args[0].GetString() == "new-window",
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::Value result) {
            if (self) self->Reply(id, true, std::move(result));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (method == "keepMiniWindow" && args.empty()) { reply(true, base::Value(KeepMiniWindow(browser))); return; }
    if (method == "spaceMeta" && args.empty()) {
      base::ListValue elsewhere, held;
      base::DictValue held_tabs, held_groups;
      for (auto* other : Owner::Live()) {
        if (other->browser->GetProfile()->GetOriginalProfile() != profile->GetOriginalProfile()) continue;
        if (other != owner && !other->space_name.empty()) elsewhere.Append(other->space_name);
      }
      if (auto* hold = SpaceHold::Get(profile->GetOriginalProfile())) {
        for (const auto& space : hold->spaces()) {
          held.Append(space.name);
          base::ListValue rows;
          base::ListValue groups;
          if (const auto* saved = space.record.FindList("groups"))
            for (size_t i = 0; i < saved->size(); ++i) {
              const auto& g = (*saved)[i].GetDict();
              groups.Append(base::DictValue().Set("id", static_cast<int>(i)).Set("name", *g.FindString("name"))
                  .Set("color", GroupColor(static_cast<tab_groups::TabGroupColorId>(*g.FindInt("color")))));
            }
          held_groups.Set(space.name, std::move(groups));
          size_t slot = 0;
          for (const auto& tab : space.tabs) {
            auto* page = hold->Contents(tab);
            const bool loaded = page && page->GetPrimaryMainFrame()->IsRenderFrameLive();
            const auto* saved_tabs = space.record.FindList("tabs");
            const int group = saved_tabs && slot < saved_tabs->size() ?
                (*saved_tabs)[slot].GetDict().FindInt("group").value_or(-1) : -1;
            ++slot;
            rows.Append(base::DictValue().Set("id", tab.id).Set("pinned", tab.pinned)
                .Set("url", page ? page->GetVisibleURL().spec() : std::string())
                .Set("groupId", group).Set("asleep", !loaded).Set("live", loaded).Set("present", page != nullptr));
          }
          held_tabs.Set(space.name, std::move(rows));
        }
      }
      auto result = base::DictValue().Set("elsewhere", std::move(elsewhere)).Set("held", std::move(held))
          .Set("heldTabs", std::move(held_tabs)).Set("heldGroups", std::move(held_groups)).Set("roomPass", LastRoomPass());
      auto* regular = profile->GetOriginalProfile();
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, regular->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "sharedRecords", "", base::DictValue()),
          base::BindOnce([](base::WeakPtr<Handler> self, base::WeakPtr<Profile> profile, std::string id, base::DictValue result, base::DictValue read) {
            if (!self || !profile) return;
            if (const auto* records = read.FindDict("records")) RecoverImportedSpaceNames(profile.get(), *records);
            result.Set("meta", profile->GetPrefs()->GetDict(kSpacesMetaPref).Clone());
            self->Reply(id, true, base::Value(std::move(result)));
          }, weak_factory_.GetWeakPtr(), regular->GetWeakPtr(), id, std::move(result)));
      return;
    }
    if (method == "spaceMetaSave" && args.size() == 1 && args[0].is_dict()) {
      if (auto* shared = DesktopSpaces::Get(profile)) shared->Metadata(args[0].GetDict());
      profile->GetOriginalProfile()->GetPrefs()->SetDict(kSpacesMetaPref, args[0].GetDict().Clone());
      // Every window's mark and menu show the same list.
      for (auto* other : Owner::Live())
        if (other != owner && other->view) other->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
            u"window.BlancPrototypeHost?.spacesChanged()", base::NullCallback());
      reply(true, base::Value(true)); return;
    }
    // Every window showing a deleted Space leaves it, and Undo puts them back.
    if (method == "spaceUnbind" && args.size() == 1 && args[0].is_string()) {
      for (auto* other : Owner::Live()) {
        if (other->browser->GetProfile() != profile || other->space_name != args[0].GetString()) continue;
        other->space_name.clear(); SetWindowSpace(other->browser, ""); other->space_saved.reset(); other->space_candidate.reset();
        other->unbound_space = args[0].GetString();
      }
      reply(true, base::Value(true)); return;
    }
    if (method == "spaceRebind" && args.size() == 1 && args[0].is_string()) {
      for (auto* other : Owner::Live()) {
        if (other->browser->GetProfile() != profile || other->unbound_space != args[0].GetString()) continue;
        if (other->space_name.empty() && other->view)
          other->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
              u"window.BlancPrototypeHost?.spaceRebind(" + base::UTF8ToUTF16(base::WriteJson(args[0]).value_or("''")) + u")",
              base::NullCallback());
      }
      reply(true, base::Value(true)); return;
    }
    // Spaces across profiles (spaces_across_profiles.inc): the menu's other
    // profiles, and opening or creating a Space in one of them.
    if (method == "spaceOtherProfiles" && args.empty()) {
      reply(true, base::Value(OtherProfilesPayload(browser))); return;
    }
    if (method == "spaceOpenInProfile" && args.size() == 2 && args[0].is_string() && args[1].is_string() &&
        args[0].GetString().size() <= 255 && !args[1].GetString().empty() && args[1].GetString().size() <= 120) {
      OpenSpaceInProfile(browser, args[0].GetString(), args[1].GetString(), SpaceElsewhereReply(id)); return;
    }
    if (method == "spaceCreateInProfile" && args.size() == 4 &&
        std::ranges::all_of(args, [](const base::Value& value) { return value.is_string(); }) &&
        args[0].GetString().size() <= 255) {
      // A name is at most 60 characters: refuse a long one before converting it.
      if (args[1].GetString().size() > 4096) {
        reply(true, base::Value(SpaceElsewhereError("invalid-name"))); return;
      }
      CreateSpaceInProfile(browser, args[0].GetString(), args[1].GetString(), args[2].GetString(),
          args[3].GetString(), SpaceElsewhereReply(id));
      return;
    }
    // Switch to tabs elsewhere from a mini window (#1734 part 2): the
    // profile's other ordinary windows (never mini or hold windows) with
    // their Space and tabs, its Spaces held live, the Spaces list and the
    // saved Space records, for the host's listMiniSwitchTabs. Rows read as
    // in the snapshot: a start page as blanc://newtab/, a renamed tab by its
    // name. "elsewhere" names every Space another window shows, closing
    // ones too, as spaceMeta does.
    if (method == "miniSwitchList" && args.empty()) {
      const auto row = [](content::WebContents* page, int slot) {
        const auto custom = CustomTabName(page);
        return base::DictValue().Set("id", sessions::SessionTabHelper::IdForTab(page).id())
            .Set("title", custom.empty() ? base::UTF16ToUTF8(page->GetTitle()) : custom).Set("url", MiniSwitchUrl(page))
            .Set("private", blanc::private_tabs::IsPrivateTab(page)).Set("slot", slot);
      };
      base::ListValue windows, held, elsewhere;
      for (auto* other : Owner::Live()) {
        auto* other_browser = other->browser.get();
        if (!other_browser || other == owner || other_browser->GetProfile() != profile) continue;
        if (!other->space_name.empty()) elsewhere.Append(other->space_name);
        if (IsMiniWindow(other_browser) || IsHoldWindow(other_browser) || other_browser->IsDeleteScheduled()) continue;
        base::ListValue rows;
        auto* other_model = other_browser->GetTabStripModel();
        for (int i = 0; i < other_model->count(); ++i) rows.Append(row(other_model->GetWebContentsAt(i), i));
        windows.Append(base::DictValue().Set("space", other->space_name).Set("tabs", std::move(rows)));
      }
      if (auto* hold = SpaceHold::Get(profile->GetOriginalProfile())) {
        for (const auto& space : hold->spaces()) {
          base::ListValue rows;
          int slot = 0;
          for (const auto& tab : space.tabs) {
            // The held tab's own id: a page rebuilt after a crash gets a new
            // one, so the host falls back to the address and slot.
            if (auto* page = hold->Contents(tab)) rows.Append(row(page, slot).Set("id", tab.id));
            ++slot;
          }
          held.Append(base::DictValue().Set("space", space.name).Set("tabs", std::move(rows)));
        }
      }
      auto listed = base::DictValue().Set("windows", std::move(windows)).Set("held", std::move(held))
          .Set("elsewhere", std::move(elsewhere)).Set("meta", profile->GetPrefs()->GetDict(kSpacesMetaPref).Clone());
      auto* regular = profile->GetOriginalProfile();
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, regular->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "sharedRecords", "", base::DictValue()),
          base::BindOnce([](base::WeakPtr<Handler> self, std::string id, base::DictValue listed, base::DictValue read) {
            if (!self) return;
            if (const auto* records = read.FindDict("records")) listed.Set("records", records->Clone());
            self->Reply(id, true, base::Value(std::move(listed)));
          }, weak_factory_.GetWeakPtr(), id, std::move(listed)));
      return;
    }
    // Brings forward the ordinary window holding the tab with this id, with
    // the tab selected (#1734 part 2); false when no such tab is open.
    if (method == "miniSwitchFocus" && args.size() == 1 && args[0].is_int()) {
      for (auto* other : Owner::Live()) {
        auto* other_browser = other->browser.get();
        if (!other_browser || other_browser->GetProfile() != profile || IsMiniWindow(other_browser) ||
            IsHoldWindow(other_browser) || other_browser->IsDeleteScheduled()) continue;
        auto* other_model = other_browser->GetTabStripModel();
        for (int i = 0; i < other_model->count(); ++i) {
          if (sessions::SessionTabHelper::IdForTab(other_model->GetWebContentsAt(i)).id() != args[0].GetInt()) continue;
          other_model->ActivateTabAt(i);
          auto* window = other_browser->GetWindow();
          if (window->IsMinimized()) window->Restore();
          window->Activate();
          reply(true, base::Value(true)); return;
        }
      }
      reply(true, base::Value(false)); return;
    }
    // In the window showing Space args[0], selects the tab with address
    // args[1] nearest its saved place args[2] (#1734 part 2: restoring can
    // drop or reorder rows) and brings the window forward.
    if (method == "miniSwitchFocusUrl" && args.size() == 3 && args[0].is_string() && args[1].is_string() && args[2].is_int()) {
      for (auto* other : Owner::Live()) {
        auto* other_browser = other->browser.get();
        if (!other_browser || other_browser->GetProfile() != profile || IsMiniWindow(other_browser) ||
            IsHoldWindow(other_browser) || other_browser->IsDeleteScheduled() || other->space_name != args[0].GetString()) continue;
        auto* other_model = other_browser->GetTabStripModel();
        int best = -1;
        for (int i = 0; i < other_model->count(); ++i)
          if (MiniSwitchUrl(other_model->GetWebContentsAt(i)) == args[1].GetString() &&
              (best < 0 || std::abs(i - args[2].GetInt()) < std::abs(best - args[2].GetInt()))) best = i;
        if (best >= 0) other_model->ActivateTabAt(best);
        auto* window = other_browser->GetWindow();
        if (window->IsMinimized()) window->Restore();
        window->Activate();
        reply(true, base::Value(best >= 0)); return;
      }
      reply(true, base::Value(false)); return;
    }
    // Answers whether a window showing the Space came forward, so the
    // caller's Island leaves the focus with it only when one did.
    if (method == "spaceFocus" && args.size() == 1 && args[0].is_string()) {
      reply(true, base::Value(FocusSpaceWindow(profile, args[0].GetString()))); return;
    }
    const bool space_named = args.size() >= 1 && args[0].is_string() && !args[0].GetString().empty() &&
        args[0].GetString().size() <= 120;
    if (method == "spaceOpenNewWindow" && args.size() == 1 && space_named) {
      PendingSpaceOpen pending;
      pending.kind = "open";
      pending.id = args[0].GetString();
      pending.done = base::BindOnce(&Handler::SpaceOpenedElsewhere, weak_factory_.GetWeakPtr(), id);
      // From a mini window (#1734) the Space opens at an ordinary window's
      // size on its display, as Open in Blanc grows it; Chromium's window
      // sizer would copy the mini window's.
      std::optional<gfx::Rect> bounds;
      if (IsMiniWindow(browser))
        bounds = MiniBounds(display::Screen::Get()->GetDisplayMatching(browser->GetWindow()->GetBounds()).work_area(), true);
      if (!NewSpaceWindow(profile, std::move(pending), bounds)) reply(false, base::Value("A new window can't open now."));
      return;
    }
    // Asked once by every new window's Island: "" or the Space it exists for,
    // {kind: 'open', id} or {kind: 'create', name, color, symbol}.
    if (method == "spacePendingOpen" && args.empty()) {
      const auto found = PendingSpaceOpens().find(browser->GetSessionID().id());
      if (found == PendingSpaceOpens().end()) {reply(true, base::Value(std::string())); return;}
      const auto& pending = found->second;
      reply(true, base::Value(pending.kind == "open"
          ? base::DictValue().Set("kind", pending.kind).Set("id", pending.id)
          : base::DictValue().Set("kind", pending.kind).Set("name", pending.name)
                .Set("color", pending.color).Set("symbol", pending.symbol)));
      return;
    }
    // [ok, detail, extra?: {error?, workspaceId?}]: an error that isn't one of
    // the Spaces codes, or a workspaceId that isn't a lowercase UUID, is dropped.
    if (method == "spacePendingDone" && args.size() >= 2 && args.size() <= 3 && args[0].is_bool() &&
        args[1].is_string() && (args.size() == 2 || args[2].is_dict() || args[2].is_none())) {
      const auto found = PendingSpaceOpens().find(browser->GetSessionID().id());
      if (found != PendingSpaceOpens().end()) {
        auto done = std::move(found->second.done);
        PendingSpaceOpens().erase(found);
        auto answer = base::DictValue().Set("ok", args[0].GetBool()).Set("detail", args[1].GetString());
        if (args.size() == 3 && args[2].is_dict()) {
          const auto& extra = args[2].GetDict();
          if (const auto* error = extra.FindString("error"); error && IsSpaceErrorCode(*error))
            answer.Set("error", *error);
          if (const auto* space = extra.FindString("workspaceId");
              space && base::Uuid::ParseLowercase(*space).is_valid()) answer.Set("workspaceId", *space);
        }
        // The window made for the Space comes forward now that it shows it
        // (NewSpaceWindow staged it without focus); on failure it closes.
        if (args[0].GetBool()) browser->GetWindow()->Activate();
        if (done) std::move(done).Run(std::move(answer));
      }
      reply(true, base::Value(true)); return;
    }
    // Move to Space ▸ (F41, shipping's space-move.js): the target's record is
    // written first, already holding the tab, and checked; only then does the
    // tab move. A failed write moves nothing. `create` makes a new Space's
    // record with just this tab (New Space…). The Space shown in another
    // window takes the tab there; any other is set aside, holding it live.
    if (method == "linkRouteDone" && args.size() == 2 && args[0].is_string() && args[1].is_bool()) {
      const auto found = PendingLinkRoutes().find(args[0].GetString());
      if (found == PendingLinkRoutes().end() || found->second.destination.get() != browser) {reply(true, base::Value(false)); return;}
      FinishLinkRoute(args[0].GetString(), args[1].GetBool()); reply(true, base::Value(true)); return;
    }
    if (method == "spaceLinkOpen" && args.size() == 3 && args[0].is_string() && args[1].is_string() && args[2].is_bool()) {
      const auto token = args[0].GetString(), name = args[1].GetString();
      const bool create = args[2].GetBool();
      if (profile->IsOffTheRecord() || owner->space_busy || owner->space_expected ||
          !base::Uuid::ParseLowercase(name).is_valid() || !SpaceLinkSource(owner, token) || name == owner->space_name) {
        reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", "refused"))); return;
      }
      const auto& meta = profile->GetPrefs()->GetDict(kSpacesMetaPref);
      const auto* items = meta.FindDict("items"); const auto* order = meta.FindList("order");
      if (!items || !order || (create ? items->contains(name) || order->size() >= 25 :
          !items->contains(name) || !std::ranges::any_of(*order, [&](const auto& v) {return v.is_string() && v.GetString() == name;}))) {
        reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", "not-found"))); return;
      }
      Owner* holder = nullptr;
      for (auto* other : Owner::Live()) {
        if (other->browser->GetProfile() != profile) continue;
        if (other->space_busy || other->space_expected) { reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", "busy"))); return; }
        if (other != owner && other->space_name == name) holder = other;
      }
      owner->space_busy = true;
      if (holder) {
        auto record = CaptureNativeSpace(holder->browser);
        if (!record) { SpaceLinkReply(id, "busy"); return; }
        SpaceLinkWrite(id, token, name, false, base::DictValue().Set("record", std::move(*record)));
      } else if (create) SpaceLinkWrite(id, token, name, true, base::DictValue());
      else SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "spaceRecord", name, base::DictValue()),
          base::BindOnce(&Handler::SpaceLinkWrite, weak_factory_.GetWeakPtr(), id, token, name, false));
      return;
    }
    if (method == "spaceMoveTab" && args.size() == 3 && args[0].is_int() && args[1].is_string() &&
        !args[1].GetString().empty() && args[1].GetString().size() <= 120 && args[2].is_bool()) {
      const int tab_id = args[0].GetInt();
      const std::string name = args[1].GetString();
      const bool create = args[2].GetBool();
      const auto refuse = [&](const char* error) {
        reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", error).Set("moved", false)));
      };
      int index = -1;
      for (int i = 0; i < model->count(); ++i)
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == tab_id) index = i;
      if (profile->IsOffTheRecord() || owner->space_busy || owner->space_expected ||
          (!create && owner->space_name == name) || !CanMoveTabToSpace(model, index)) { refuse("refused"); return; }
      Owner* holder = nullptr;
      for (auto* other : Owner::Live())
        if (other != owner && other->browser->GetProfile() == profile && other->space_name == name) holder = other;
      auto* hold = SpaceHold::Get(profile);
      if (create && (holder || (hold && hold->Find(name)))) { refuse("refused"); return; }
      if (holder) {
        if (holder->space_busy || holder->space_expected) { refuse("busy"); return; }
        auto capture = CaptureNativeSpace(holder->browser);
        if (!capture) { refuse("busy"); return; }
        SpaceMoveWrite(id, tab_id, name, create, base::DictValue().Set("record", std::move(*capture)));
        return;
      }
      if (create) { SpaceMoveWrite(id, tab_id, name, true, base::DictValue()); return; }
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              "spaceRecord", name, base::DictValue()),
          base::BindOnce(&Handler::SpaceMoveWrite, weak_factory_.GetWeakPtr(), id, tab_id, name, false));
      return;
    }
    if (method == "spaceMoveGroup" && args.size() == 3 && args[0].is_string() &&
        args[1].is_string() && args[2].is_bool()) {
      const auto group = FindGroup(model, args[0].GetString());
      base::ListValue ids;
      if (group) for (int i = 0; i < model->count(); ++i)
        if (model->GetTabGroupForTab(i) == group)
          ids.Append(sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id());
      Handle(base::ListValue().Append(id).Append("spaceMoveTabs").Append(base::ListValue()
          .Append(std::move(ids)).Append(args[1].Clone()).Append(args[2].Clone()).Append(args[0].Clone())));
      return;
    }
    if (method == "spaceMoveTabs" && (args.size() == 3 || (args.size() == 4 && args[3].is_string())) && args[0].is_list() && args[1].is_string() &&
        !args[1].GetString().empty() && args[1].GetString().size() <= 120 && args[2].is_bool()) {
      const auto& name = args[1].GetString();
      const bool create = args[2].GetBool();
      const std::string group_id = args.size() == 4 ? args[3].GetString() : "";
      const auto rows = SpaceGroupRows(model, args[0].GetList(), group_id);
      if (profile->IsOffTheRecord() || owner->space_busy || owner->space_expected ||
          (!create && owner->space_name == name) || !rows) {
        reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", "refused").Set("movedCount", 0))); return;
      }
      Owner* holder = nullptr;
      for (auto* other : Owner::Live()) {
        if (other->browser->GetProfile() != profile) continue;
        if (other->space_busy || other->space_expected) {
          reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", "busy").Set("movedCount", 0))); return;
        }
        if (other != owner && other->space_name == name) holder = other;
      }
      auto* hold = SpaceHold::Get(profile);
      if (create && (holder || (hold && hold->Find(name)))) {
        reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", "refused").Set("movedCount", 0))); return;
      }
      owner->space_busy = true;
      if (holder) {
        auto capture = CaptureNativeSpace(holder->browser);
        if (!capture) { SpaceBatchReply(id, "busy", 0, false); return; }
        SpaceBatchWrite(id, args[0].GetList().Clone(), name, create, group_id, base::DictValue().Set("record", std::move(*capture)));
      } else if (create) SpaceBatchWrite(id, args[0].GetList().Clone(), name, true, group_id, base::DictValue());
      else SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"), "spaceRecord", name, base::DictValue()),
          base::BindOnce(&Handler::SpaceBatchWrite, weak_factory_.GetWeakPtr(), id, args[0].GetList().Clone(), name, false, group_id));
      return;
    }
    if (method == "spaceReveal" && args.size() == 1 && space_named) {
      if (GetBrowserWindowCreationStatusForProfile(*profile) != BrowserWindowInterface::CreationStatus::kOk) {
        reply(false, base::Value("A new window can't open now.")); return;
      }
      const std::string name = args[0].GetString();
      std::vector<bool> pinned;
      std::vector<std::unique_ptr<content::WebContents>> pages;
      if (auto* hold = SpaceHold::Get(profile)) pages = hold->GiveSpace(name, &pinned);
      // A page that crashed while held would show blank; it has nothing to keep.
      for (auto& page : pages) if (page && page->IsCrashed()) page.reset();
      if (std::ranges::any_of(pages, [](const auto& page) { return !!page; })) {
        auto* created = CreateBlancWindow(BrowserWindowCreateParams(profile, true), waap::NewWindowCreationSource::kMoveTabsToNewWindow);
        for (size_t i = 0; i < pages.size(); ++i) {
          if (!pages[i]) continue;
          ShowHeldPage(created, std::move(pages[i]),
              created->GetTabStripModel()->empty() ? AddTabTypes::ADD_ACTIVE : AddTabTypes::ADD_NONE, pinned[i]);
        }
        for (auto* other : Owner::Live()) if (other->browser == created) other->unbound_space = name;
        created->GetWindow()->Show();
      }
      reply(true, base::Value(true)); return;
    }
    if (method == "spaceProtection" && args.empty()) {
      base::ListValue pages;
      for (int i = 0; i < model->count(); ++i) {
        auto* tab = model->GetWebContentsAt(i);
        const int tab_id = sessions::SessionTabHelper::IdForTab(tab).id();
        int popups = 0;
        GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* candidate) {
          if (candidate == browser || IsHoldWindow(candidate)) return true;
          auto* tabs = candidate->GetTabStripModel();
          for (int j = 0; j < tabs->count(); ++j) {
            auto* opener = tabs->GetWebContentsAt(j)->GetOpener();
            if (opener && content::WebContents::FromRenderFrameHost(opener) == tab) ++popups;
          }
          return true;
        });
        auto* opener = tab->GetOpener();
        const char* reason = TabIsCapturing(tab) ? "capture" : popups ? "popup"
            : MainDocumentLoading(tab) ? "loading"
            : opener && opener->IsRenderFrameLive() && !owner->background_opened.contains(tab_id) ? "opener"
            : nullptr;
        if (!reason) continue;
        pages.Append(base::DictValue().Set("id", base::NumberToString(tab_id))
            .Set("title", base::UTF16ToUTF8(tab->GetTitle())).Set("reason", reason));
        if (pages.size() == 20) break;
      }
      reply(true, base::Value(std::move(pages)));
      return;
    }
    // A record no window is showing: a blank new Space, or forgetting one.
    if ((method == "spaceCreateBlank" || method == "spaceForget") && args.size() == 1 && args[0].is_string() &&
        !args[0].GetString().empty() && args[0].GetString().size() <= 120 && !profile->IsOffTheRecord()) {
      base::DictValue blank;
      if (method == "spaceForget") {
        if (auto* hold = SpaceHold::Get(profile)) hold->Forget(args[0].GetString());
      }
      if (method == "spaceCreateBlank") {
        base::ListValue tabs;
        tabs.Append(base::DictValue().Set("url", "chrome://newtab/").Set("pinned", false).Set("group", -1));
        blank.Set("tabs", std::move(tabs));
        blank.Set("groups", base::ListValue());
        blank.Set("active", 0);
      }
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              method == "spaceForget" ? std::string("spaceForget") : std::string("previewSpaceSave"),
              args[0].GetString(), std::move(blank)),
          base::BindOnce(&Handler::SpaceStored, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (method == "previewSpaceSave" || method == "previewSpaceOpen" || method == "previewSpaceList" || method == "previewSpaceRecover") {
      const bool list = method == "previewSpaceList" || method == "previewSpaceRecover";
      if (profile->IsOffTheRecord() || owner->space_busy ||
          (list ? !args.empty() : args.size() != 1 || !args[0].is_string() ||
              args[0].GetString().empty() || args[0].GetString().size() > 120)) {
        reply(false, base::Value("Space operation unavailable.")); return;
      }
      const std::string name = list ? "" : args[0].GetString();
      for (auto* other : Owner::Live()) {
        if (other != owner && other->browser->GetProfile() == profile &&
            (other->space_busy || (!list && other->space_name == name))) {
          reply(false, base::Value("Space operation belongs to another window.")); return;
        }
      }
      auto captured = list ? std::make_optional(base::DictValue()) : CaptureNativeSpace(browser);
      if (!captured || (method == "previewSpaceOpen" &&
          (!owner->space_saved || *owner->space_saved != *captured))) {
        reply(false, base::Value("Save the complete current window before switching.")); return;
      }
      owner->space_pending_ids.clear();
      for (int i = 0; i < model->count(); ++i)
        owner->space_pending_ids.push_back(sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id());
      owner->space_busy = true;
      auto disk_capture = captured->Clone();
      if (method == "previewSpaceOpen") {
        disk_capture.Set("_source_name", owner->space_name);
        const auto identity = WindowIdentity(browser);
        disk_capture.Set("_source_window", identity);
        auto* service = SessionServiceFactory::GetForProfile(profile);
        if (!service || identity.empty()) {
          owner->space_busy = false;
          reply(false, base::Value("Session metadata save unavailable.")); return;
        }
        space_save_pending_ = true;
        const uint64_t generation = ++space_save_generation_;
        base::ListValue source_ids;
        // One identity per saved tab: a private tab isn't saved, and a window
        // of only private tabs saves a Start Page no live tab stands for.
        for (int i = 0; i < model->count(); ++i) {
          auto* tab = model->GetWebContentsAt(i);
          if (blanc::private_tabs::IsPrivateTab(tab)) continue;
          const auto tab_identity = TabIdentity(tab);
          source_ids.Append(tab_identity);
          service->AddTabExtraData(browser->GetSessionID(),
              sessions::SessionTabHelper::IdForTab(tab), kTabIdentityKey, tab_identity);
        }
        if (source_ids.empty()) source_ids.Append(base::Uuid::GenerateRandomV4().AsLowercaseString());
        disk_capture.Set("_source_tabs", std::move(source_ids));
        service->AddWindowExtraData(browser->GetSessionID(), kWindowIdentityKey, identity);
        service->SaveAndFlushSession(base::BindOnce(&Handler::SpaceSaveAcknowledged,
            weak_factory_.GetWeakPtr(), id, name, std::move(*captured),
            std::move(disk_capture), browser->GetWeakPtr(), identity, generation));
        base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
            base::BindOnce(&Handler::SpaceSaveTimeout, weak_factory_.GetWeakPtr(), id, generation),
            base::Seconds(8));
        return;
      }
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&SpaceDisk, profile->GetPath().AppendASCII("BlancPrototypeSpaces.json"),
              method, name, std::move(disk_capture)),
          base::BindOnce(&Handler::SpaceReady, weak_factory_.GetWeakPtr(), id, method, name, std::move(*captured)));
      return;
    }
    if (method == "previewPageCommand" && args.size() == 1 && args[0].is_string()) {
      const std::map<std::string, int> commands = {
        {"restore", IDC_RESTORE_TAB}, {"slot1", IDC_SELECT_TAB_0}, {"slot2", IDC_SELECT_TAB_1}, {"slot3", IDC_SELECT_TAB_2},
        {"slot4", IDC_SELECT_TAB_3}, {"slot5", IDC_SELECT_TAB_4}, {"slot6", IDC_SELECT_TAB_5},
        {"slot7", IDC_SELECT_TAB_6}, {"slot8", IDC_SELECT_TAB_7}, {"slot9", IDC_SELECT_LAST_TAB},
        {"closeWindow", IDC_CLOSE_WINDOW}, {"find", IDC_FIND}, {"newTab", IDC_NEW_TAB},
        {"newPrivateTab", IDC_NEW_INCOGNITO_WINDOW},
        {"history", IDC_SHOW_HISTORY}, {"downloads", IDC_SHOW_DOWNLOADS},
        {"bookmarks", IDC_SHOW_BOOKMARK_MANAGER}, {"settings", IDC_OPTIONS},
        {"nextTab", IDC_SELECT_NEXT_TAB}, {"previousTab", IDC_SELECT_PREVIOUS_TAB},
        {"hardReload", IDC_RELOAD_BYPASSING_CACHE}, {"close", IDC_CLOSE_TAB},
        {"zoomIn", IDC_ZOOM_PLUS}, {"zoomOut", IDC_ZOOM_MINUS},
        {"zoomReset", IDC_ZOOM_NORMAL}, {"print", IDC_PRINT},
        // /reader is Chromium's Reading Mode (owner, 2026-11-02), toggled as
        // its keyboard shortcut toggles it.
        {"readingMode", IDC_SHOW_READING_MODE_KEYBOARD}};
      const auto command = commands.find(args[0].GetString());
      if (command == commands.end()) { reply(false, base::Value("Unknown page command.")); return; }
      if (command->second == IDC_CLOSE_TAB && model->count() < 2) { reply(true, base::Value(false)); return; }
      // Browser commands already target the focused native WebContents. Do
      // not rewrite explicit row close actions or main-scoped navigation IDs.
      reply(true, base::Value(chrome::ExecuteCommand(browser, command->second)));
      return;
    }
    if (method == "keepGlanceAsSplit" && args.empty() && owner->overlay_glance >= 0) {
      reply(true, base::Value(false)); return;
    }
    if (method == "keepGlanceAsSplit" && args.empty()) {
      // Convert only this window's live, visible temporary pair. Never infer
      // ownership from caller-supplied tab IDs or a persistent split.
      const int main = owner->MainIndex();
      int reference = -1;
      for (int i = 0; i < model->count(); ++i) {
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() ==
            owner->glance_reference) reference = i;
      }
      const auto split = main >= 0 ? model->GetSplitForTab(main) : std::nullopt;
      if (owner->glance_main < 0 || reference < 0 || main == reference || !split ||
          sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(main)).id() != owner->glance_main ||
          model->GetSplitForTab(reference) != split ||
          (model->active_index() != main && model->active_index() != reference) ||
          TabPinned(model, main) || TabPinned(model, reference) ||
          model->GetWebContentsAt(main)->GetUserData(kPersistentSplitKey) ||
          model->GetWebContentsAt(reference)->GetUserData(kPersistentSplitKey)) {
        reply(true, base::Value(false)); return;
      }
      // previewGlancePair already moved the reference into main's group (if
      // they differed) when Glance opened, silently. Report that move now,
      // as the pair becomes a lasting split, rather than never.
      const auto current_group = model->GetTabGroupForTab(reference);
      std::string moved_into_group;
      if (current_group && current_group != owner->glance_origin_group) {
        if (const auto* visuals = GroupVisuals(model, *current_group))
          moved_into_group = base::UTF16ToUTF8(visuals->title());
      }
      // Match the shipping conversion: main first, equal widths, main focused.
      if (main > reference) model->ReverseTabsInSplit(*split);
      const int main_id = owner->glance_main;
      for (int i = 0; i < model->count(); ++i) {
        if (model->GetSplitForTab(i) != split) continue;
        const bool is_main = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == main_id;
        MarkPersistentSplit(browser, model->GetWebContentsAt(i), true, is_main);
      }
      owner->glance_main = owner->glance_reference = -1;
      model->UpdateSplitRatio(*split, 0.5);
      for (int i = 0; i < model->count(); ++i) {
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == main_id) {
          model->ActivateTabAt(i); break;
        }
      }
      reply(true, base::Value(base::DictValue().Set("ok", true).Set("movedIntoGroup", moved_into_group)));
      return;
    }
    // Native split foundation only: UI exposure waits for Glance role/focus
    // parity. Never merge pin/group ownership as a side effect of a probe.
    if ((method == "previewGlancePair" || method == "previewSplitPair" || method == "createSplit") && args.size() == 2 &&
        args[0].is_int() && args[1].is_int()) {
      // Change a temporary reference in one native operation. Publishing an
      // empty intermediate pair would reset the header's identity cross-fade.
      if (method == "previewGlancePair" && owner->glance_main >= 0) {
        if (args[0].GetInt() != owner->glance_main) { reply(true, base::Value(false)); return; }
        if (args[1].GetInt() == owner->glance_reference) { reply(true, base::Value(true)); return; }
        content::WebContents* main = nullptr;
        content::WebContents* replacement = nullptr;
        for (int i = 0; i < model->count(); ++i) {
          const int tab_id = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id();
          if (tab_id == owner->glance_main) main = model->GetWebContentsAt(i);
          if (tab_id == args[1].GetInt() && !model->GetSplitForTab(i)) replacement = model->GetWebContentsAt(i);
        }
        if (!main || !replacement || main == replacement) { reply(true, base::Value(false)); return; }
        EndGlance(owner, main);
      }
      // PR993: a visible split owns both panes. Even a request naming two
      // loose tabs must not replace that presentation with temporary Glance.
      // Over a visible split, Glance floats over both panes in a view of its
      // own (F53-29, shipping v1.47.0); the split is left as it is.
      if (method == "previewGlancePair" && model->active_index() >= 0 &&
          model->GetSplitForTab(model->active_index())) {
        auto* target = TabById(model, args[1].GetInt());
        const bool from_split = args[0].GetInt() == sessions::SessionTabHelper::IdForTab(model->GetActiveWebContents()).id() ||
            owner->overlay_panes.contains(args[0].GetInt());
        reply(true, base::Value(target && from_split && OpenOverlayGlance(owner, target))); return;
      }
      int first = -1, second = -1;
      for (int i = 0; i < model->count(); ++i) {
        const int tab_id = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id();
        if (tab_id == args[0].GetInt()) first = i;
        if (tab_id == args[1].GetInt()) second = i;
      }
      if (first < 0 || second < 0 || first == second ||
          (method == "previewSplitPair" && (TabPinned(model, first) || TabPinned(model, second) ||
                                            model->GetTabGroupForTab(first) || model->GetTabGroupForTab(second))) ||
          model->GetSplitForTab(first) || model->GetSplitForTab(second)) {
        reply(true, base::Value(false)); return;
      }
      if (method == "previewGlancePair") {
        owner->glance_origin_index = second;
        owner->glance_origin_pinned = TabPinned(model, second);
        owner->glance_origin_group = model->GetTabGroupForTab(second);
      }
      if (method == "createSplit" || method == "previewGlancePair") {
        auto* initiating = model->GetWebContentsAt(first);
        auto* other = model->GetWebContentsAt(second);
        // Shipping Blanc pins the whole split when either member is pinned.
        // Pinning moves tabs, so preserve contents identity and re-read indices.
        const bool pin_split = TabPinned(model, first) || TabPinned(model, second);
        if (pin_split) {
          SetPinnedTab(model, model->GetIndexOfWebContents(initiating), true);
          SetPinnedTab(model, model->GetIndexOfWebContents(other), true);
          first = model->GetIndexOfWebContents(initiating);
          second = model->GetIndexOfWebContents(other);
        }
        const auto group = model->GetTabGroupForTab(first);
        if (model->GetTabGroupForTab(second) != group) {
          if (group) AddToPinnedGroup(model, {second}, *group);
          else RemovePinnedGroup(model, {second});
          first = model->GetIndexOfWebContents(initiating);
          second = model->GetIndexOfWebContents(other);
        }
      }
      MarkPersistentSplit(browser, model->GetWebContentsAt(first), method != "previewGlancePair", true);
      MarkPersistentSplit(browser, model->GetWebContentsAt(second), method != "previewGlancePair");
      const bool reverse = first > second;
      // Chromium styles the pair as it makes the split: no padding for a Glance.
      owner->glance_opening = method == "previewGlancePair";
      const auto split = model->AddToNewSplit({first, second},
          split_tabs::SplitTabVisualData(split_tabs::SplitTabLayout::kSideBySide, method != "previewGlancePair" ? 0.5 : 0.62),
          split_tabs::SplitTabCreatedSource::kToolbarButton);
      if (reverse) model->ReverseTabsInSplit(split);
      owner->glance_opening = false;
      owner->glance_main = method != "previewGlancePair" ? -1 : args[0].GetInt();
      owner->glance_reference = method != "previewGlancePair" ? -1 : args[1].GetInt();
      if (method != "previewGlancePair") model->ActivateTabAt(first);
      reply(true, base::Value(true)); return;
    }
    if (method == "resizeSplit" && args.size() == 3 && args[0].is_int() &&
        args[1].is_int() && args[2].is_double()) {
      const double ratio = args[2].GetDouble();
      int first = -1, second = -1;
      for (int i = 0; i < model->count(); ++i) {
        const int tab_id = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id();
        if (tab_id == args[0].GetInt()) first = i;
        if (tab_id == args[1].GetInt()) second = i;
      }
      const auto split = first >= 0 ? model->GetSplitForTab(first) : std::nullopt;
      if ((owner->split_geometry.FindString("mode") && *owner->split_geometry.FindString("mode") != "columns") ||
          !std::isfinite(ratio) || ratio < 0.2 || ratio > 0.8 || first < 0 ||
          second <= first || !split || model->GetSplitForTab(second) != split ||
          model->GetSplitForTab(model->active_index()) != split ||
          !model->GetWebContentsAt(first)->GetUserData(kPersistentSplitKey)) {
        reply(true, base::Value(false)); return;
      }
      if (profile->IsOffTheRecord()) {
        model->UpdateSplitRatio(*split, ratio);
        reply(true, base::Value(true)); return;
      }
      const auto key = RatioIdentity(browser, first, second);
      if (key.empty()) { reply(false, base::Value("Split identity unavailable.")); return; }
      const auto value = base::NumberToString(ratio);
      ++owner->pending_ratio_writes;
      SpaceRunner()->PostTaskAndReplyWithResult(FROM_HERE,
          base::BindOnce(&WriteRatio, RatioPath(profile, key), value),
          base::BindOnce([](base::WeakPtr<Handler> handler, base::WeakPtr<Owner> owner,
                            base::WeakPtr<Profile> profile, std::string id,
                            base::WeakPtr<BrowserWindowInterface> browser,
                            int first, int second, std::string key, std::string value,
                            base::FilePath path, bool saved) {
            if (owner) --owner->pending_ratio_writes;
            if (handler) {
              handler->RatioWritten(id, browser, first, second, key, value, path, saved);
              return;
            }
            // Weak-binding the entire completion discarded orphan cleanup.
            // Flush native close commands before retiring the abandoned intent.
            if (saved && profile) FlushRatioIntent(profile, path, value);
          }, weak_factory_.GetWeakPtr(), owner->GetWeakPtr(), profile->GetWeakPtr(),
             id, browser->GetWeakPtr(), first, second, key, value, RatioPath(profile, key)));
      return;
    }
    // The card's frame, from the host (F34): the page and the chrome around it.
    if (method == "glanceFrame" && args.size() == 8 &&
        std::all_of(args.begin(), args.end(), [](const base::Value& value) { return value.is_int(); })) {
      if (owner->glance_main < 0 && owner->overlay_glance < 0) { reply(true, base::Value(false)); return; }
      const gfx::Rect page(args[0].GetInt(), args[1].GetInt(), args[2].GetInt(), args[3].GetInt());
      const gfx::Rect chrome(args[4].GetInt(), args[5].GetInt(), args[6].GetInt(), args[7].GetInt());
      owner->glance_page = page;
      owner->glance_ring = {
          gfx::Rect(chrome.x(), chrome.y(), chrome.width(), page.y() - chrome.y()),
          gfx::Rect(chrome.x(), page.y(), page.x() - chrome.x(), page.height()),
          gfx::Rect(page.right(), page.y(), chrome.right() - page.right(), page.height()),
          gfx::Rect(chrome.x(), page.bottom(), chrome.width(), chrome.bottom() - page.bottom())};
      PlaceOverlayGlance(owner);
      if (auto* view = BrowserView::GetBrowserViewForBrowser(browser)) view->multi_contents_view()->InvalidateLayout();
      reply(true, base::Value(true)); return;
    }
    // The remembered card: fractions of the page area, or none. Device-wide.
    if (method == "glanceSaveFrame" && args.size() == 1 && (args[0].is_dict() || args[0].is_none())) {
      PrefService* local = g_browser_process->local_state();
      if (args[0].is_dict()) local->SetDict(kGlanceFramePref, args[0].GetDict().Clone());
      else local->ClearPref(kGlanceFramePref);
      reply(true, base::Value(true)); return;
    }
    // Keyboard focus moves between the two pages without ending the Glance.
    if (method == "focusGlancePane" && args.size() == 1 && args[0].is_int()) {
      ActivateBrowserWindow(owner);
      if (owner->overlay_glance >= 0) {
        auto* target = TabById(model, args[0].GetInt());
        if (target && args[0].GetInt() == owner->overlay_glance) { target->Focus(); reply(true, base::Value(true)); return; }
        if (target && owner->overlay_panes.contains(args[0].GetInt())) {
          model->ActivateTabAt(model->GetIndexOfWebContents(target)); target->Focus();
          reply(true, base::Value(true)); return;
        }
        reply(true, base::Value(false)); return;
      }
      for (int i = 0; i < model->count(); ++i) {
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() != args[0].GetInt()) continue;
        if (args[0].GetInt() != owner->glance_main && args[0].GetInt() != owner->glance_reference) break;
        model->ActivateTabAt(i);
        model->GetWebContentsAt(i)->Focus();
        reply(true, base::Value(true)); return;
      }
      reply(true, base::Value(false)); return;
    }
    if ((method == "openGlanceAsTab" || method == "closeGlance") && args.empty()) {
      if (owner->overlay_glance >= 0) {
        const int glance = owner->overlay_glance;
        EndOverlayGlance(owner, method == "closeGlance");
        if (method == "openGlanceAsTab")
          if (auto* tab = TabById(model, glance)) model->ActivateTabAt(model->GetIndexOfWebContents(tab));
        reply(true, base::Value(true)); return;
      }
      if (owner->glance_main < 0) { reply(true, base::Value(false)); return; }
      content::WebContents* target = nullptr;
      const int wanted = method == "openGlanceAsTab" ? owner->glance_reference : owner->glance_main;
      for (int i = 0; i < model->count(); ++i)
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == wanted)
          target = model->GetWebContentsAt(i);
      EndGlance(owner, target);
      reply(true, base::Value(true)); return;
    }
    if ((method == "previewGlanceClose" || method == "removeFromSplit") && args.size() == 1 && args[0].is_int()) {
      for (int i = 0; i < model->count(); ++i) {
        if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() != args[0].GetInt()) continue;
        const auto split = model->GetSplitForTab(i);
        if (split) {
          int after = i;
          for (int member = 0; member < model->count(); ++member)
            if (model->GetSplitForTab(member) == split) after = std::max(after, member);
          auto* removed = model->GetWebContentsAt(i);
          model->RemoveSplit(*split);
          if (method == "removeFromSplit") {
            if (after != i) model->MoveWebContentsAt(i, after, false);
            model->ActivateTabAt(model->GetIndexOfWebContents(removed));
          }
        }
        // Clear stale temporary ownership before a synchronous Spaces capture.
        // Snapshot polling must not be required to make saving available again.
        owner->MainIndex();
        reply(true, base::Value(split.has_value())); return;
      }
      reply(true, base::Value(false)); return;
    }
    if ((method == "allowAdsOnActiveSite" || method == "toggleAdblock") && args.size() == 1 && args[0].is_string()) {
      const int active = owner->MainIndex();
      auto* current = active >= 0 ? model->GetWebContentsAt(active) : nullptr;
      const GURL url = current ? current->GetLastCommittedURL() : GURL();
      // A site action binds to the document the UI shows and refuses while a
      // navigation is pending, even if an earlier snapshot is still visible;
      // a page still loading its own resources is that document. The global
      // switch, as shipping's /block-ads, works whatever the page.
      const bool navigating = !current || current->GetController().GetPendingEntry() ||
          current->GetVisibleURL() != url;
      const bool site_action = method == "allowAdsOnActiveSite" ||
          (url.SchemeIsHTTPOrHTTPS() && blanc::BlockingSiteExcepted(profile, url));
      if (site_action && (navigating || url != GURL(args[0].GetString()))) {
        reply(false, base::Value("The page changed; reopen site protection.")); return;
      }
      bool changed = false;
      if (method == "allowAdsOnActiveSite") {
        changed = blanc::SetBlockingSiteException(profile, url, true);
      } else if (blanc::BlockingSiteExcepted(profile, url)) {
        changed = blanc::SetBlockingSiteException(profile, url, false) &&
                  blanc::SetBlockingEnabled(profile, true);
      } else {
        changed = blanc::SetBlockingEnabled(profile, !blanc::BlockingEnabled(profile));
      }
      if (!changed) { reply(false, base::Value("Blocking policy could not be changed.")); return; }
      profile->GetOriginalProfile()->GetPrefs()->CommitPendingWrite();
      if (!navigating && url.SchemeIsHTTPOrHTTPS())
        current->GetController().Reload(content::ReloadType::NORMAL, false);
      reply(true, base::Value(true)); return;
    }
    if (method == "blockerRecovery" && args.empty()) {
      if (std::string_view(blanc::BlockerHealth()) != "unavailable") {
        reply(true, base::Value(false)); return;
      }
      owner->blocker_recovery_dialog.RunAndReset();
      owner->blocker_recovery_dialog.ReplaceClosure(ShowBlockerRecovery());
      reply(true, base::Value(true)); return;
    }
    if (method == "acknowledgeDownloads" && args.empty()) {
      utility_sheet::DownloadActivity::Get(profile)->Acknowledge(profile);
      reply(true, base::Value(true)); return;
    }
    if (method == "snapshot") {
      RecoverRatios(owner);
      MaybeRollback(owner);
      MaybeAutosave(owner);
      reply(true, base::Value(Snapshot(browser, owner).Set("downloadsActivity", utility_sheet::DownloadActivity::Get(profile)->Read(profile))));
      return;
    }
    if (method == "reopenClosedTab" || method == "reopenClosedEntry" ||
        method == "forgetClosedEntry" || method == "clearClosedEntries") {
      auto* service = ClosedService(profile);
      if (!service) { reply(true, base::Value(false)); return; }
      if (method == "clearClosedEntries" && args.empty()) {
        if (auto* hold = SpaceHold::Get(profile)) hold->ClearClosed();
        service->ClearEntries(); reply(true, base::Value(true)); return;
      }
      auto* context = BrowserLiveTabContext::From(browser);
      if (method == "reopenClosedTab" && args.empty()) {
        if (!service->entries().empty())
          if (auto batch = RestoreClosedBatch(browser, service, *service->entries().front())) {reply(true, base::Value(*batch)); return;}

        if (!service->entries().empty() && RestoreHeldClosed(browser, service, service->entries().front()->id)) {
          reply(true, base::Value(true)); return;
        }
        if (!service->entries().empty()) {
          auto partial = RestorePartialSplit(browser, service, *service->entries().front());
          if (partial) { reply(true, base::Value(*partial)); return; }
        }
        const auto collapsed = service->entries().empty() ? std::nullopt
            : ClosedGroupCollapsed(*service->entries().front());
        const auto saved_group = service->entries().empty() ? std::nullopt
            : ClosedSavedGroup(*service->entries().front());
        const auto split_focus = service->entries().empty() ? std::nullopt
            : ClosedSplitFocus(*service->entries().front());
        // UNKNOWN disposition routes an old browser ID to another window
        // after restart. Blanc reopens a closed split into the current window.
        const auto restored = service->entries().empty() ? std::vector<sessions::LiveTab*>()
            : RestoreEntry(service, context, service->entries().front()->id,
                  split_focus ? WindowOpenDisposition::kNewForegroundTab : WindowOpenDisposition::kUnknown)
                  .value_or(std::vector<sessions::LiveTab*>());
        RestoreClosedSplitMetadata(browser, split_focus, restored);
        const bool group_restored = RestoreClosedGroupCollapsed(
            browser, collapsed, saved_group, restored);
        reply(true, base::Value(!restored.empty() || group_restored));
        return;
      }
      int entry_id = 0;
      if (args.size() != 1 || !args[0].is_string() ||
          !base::StringToInt(args[0].GetString(), &entry_id) || entry_id <= 0) {
        reply(false, base::Value("Expected a closed entry ID.")); return;
      }
      // Only top-level entries from this profile can be addressed.
      for (const auto& entry : service->entries()) {
        if (entry->id.id() != entry_id) continue;
        const auto id_to_restore = entry->id;
        if (method == "forgetClosedEntry") {
          const auto batch_ids = ClosedBatchEntries(service, ClosedBatchId(*entry));
          if (!batch_ids.empty()) {
            for (const auto batch_id : batch_ids) {
              if (auto* hold = SpaceHold::Get(profile)) hold->ForgetClosed(batch_id.id());
              service->RemoveEntryById(batch_id);
            }
            reply(true, base::Value(true)); return;
          }
          if (auto* hold = SpaceHold::Get(profile)) hold->ForgetClosed(entry_id);
          service->RemoveEntryById(id_to_restore);
          reply(true, base::Value(true));
        } else {
          if (auto batch = RestoreClosedBatch(browser, service, *entry)) {reply(true, base::Value(*batch)); return;}
          if (RestoreHeldClosed(browser, service, id_to_restore)) { reply(true, base::Value(true)); return; }
          auto partial = RestorePartialSplit(browser, service, *entry);
          if (partial) { reply(true, base::Value(*partial)); return; }
          const auto collapsed = ClosedGroupCollapsed(*entry);
          const auto saved_group = ClosedSavedGroup(*entry);
          const auto split_focus = ClosedSplitFocus(*entry);
          const auto restored = RestoreEntry(service, context, id_to_restore);
          if (restored) {
            RestoreClosedSplitMetadata(browser, split_focus, *restored);
            RestoreClosedGroupCollapsed(browser, collapsed, saved_group, *restored);
          }
          reply(true, base::Value(restored.has_value()));
        }
        return;
      }
      reply(true, base::Value(false)); return;
    }
    if (method == "listFavorites" && args.empty()) {
      // A private window or a model still loading lists nothing.
      reply(true, base::Value(ListFavorites(LoadedBookmarkModel(profile))));
      return;
    }
    // Favorites is a page in a tab of its own (F63, owner 2026-11-18): the
    // host's blanc://bookmarks and openPage('bookmarks') open or switch to it.
    if (method == "openFavorites" && args.empty()) {
      reply(true, base::Value(OpenFavoritesTab(GetOwner(web_ui()->GetWebContents())->browser.get())));
      return;
    }
    // ---- The utility sheet's pages (S1.5): host.js's sheetBridge answers
    // shipping's window.bowserPages through these. A private window has no
    // history of its own to show. Favorites left the sheet for a tab
    // (FavoritesHandler).
    if (method.starts_with("sheet")) {
      if (profile->IsOffTheRecord()) { reply(false, base::Value("Open this page from a regular window.")); return; }
      auto* history = HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS);
      // Every visit, newest first, as shipping's history list (5,000 at most);
      // host.js matches the search text as shipping's listHistory does.
      if (method == "sheetHistory" && args.empty()) {
        if (!history) { reply(true, base::Value(base::ListValue())); return; }
        history::QueryOptions options;
        options.max_count = utility_sheet::kHistoryVisitsLimit;
        options.duplicate_policy = history::QueryOptions::KEEP_ALL_DUPLICATES;
        history->QueryHistory(std::u16string(), options,
            base::BindOnce(&Handler::HistoryReady, weak_factory_.GetWeakPtr(), id), &tracker_);
        return;
      }
      // Shipping's removeVisit(url, visitedAt): that one visit.
      if (method == "sheetHistoryRemove" && args.size() == 2 && args[0].is_string() &&
          (args[1].is_double() || args[1].is_int())) {
        const GURL url(args[0].GetString());
        if (!history || !IsFavoritable(url)) { reply(false, base::Value("This visit can’t be removed here.")); return; }
        const auto at = base::Time::FromMillisecondsSinceUnixEpoch(args[1].GetDouble());
        history->ExpireHistoryBetween({url}, /*restrict_app_id=*/std::nullopt, at, at + base::Milliseconds(1),
            /*user_initiated=*/true, base::BindOnce(&Handler::HistoryCleared, weak_factory_.GetWeakPtr(), id),
            &tracker_);
        return;
      }
      if (method == "sheetDownloads" && args.empty()) {
        reply(true, base::Value(utility_sheet::Downloads(profile)));
        return;
      }
      if (method == "sheetDownload" && args.size() == 2 && args[0].is_string() && args[1].is_string()) {
        utility_sheet::DownloadAction(profile, args[0].GetString(), args[1].GetString());
        reply(true, base::Value(true));
        return;
      }
      if (method == "sheetDownloadsClear" && args.empty()) {
        utility_sheet::ClearFinishedDownloads(profile);
        reply(true, base::Value(true));
        return;
      }
      reply(false, base::Value("Unknown utility sheet request."));
      return;
    }
    if (method == "listHistory" && args.size() == 1 && args[0].is_int()) {
      // Never resolve the service through an off-the-record profile: the
      // factory would hand back the regular profile's history.
      auto* service = profile->IsOffTheRecord() ? nullptr
          : HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS);
      if (!service) { reply(true, base::Value(base::ListValue())); return; }
      history::QueryOptions options;
      options.max_count = std::clamp(args[0].GetInt(), 1, kHistoryLimit);
      options.duplicate_policy = history::QueryOptions::REMOVE_ALL_DUPLICATES;
      service->QueryHistory(std::u16string(), options,
          base::BindOnce(&Handler::HistoryReady, weak_factory_.GetWeakPtr(), id),
          &tracker_);
      return;
    }
    // A bang was used in a normal window (host.js); shipping records it in
    // main and never from a private tab.
    if (method == "recordRecentBang" && args.size() == 1 && args[0].is_string()) {
      if (profile->IsOffTheRecord()) { reply(false, base::Value("Private windows keep no recent bangs.")); return; }
      blanc::browser_api::bangs::RecordRecent(*profile->GetPrefs(), args[0].GetString());
      reply(true, base::Value(true));
      return;
    }
    if (method == "archiveList" && args.empty()) {
      auto rows = ArchiveEntries(profile->GetOriginalProfile());
      for (auto& value : rows) {
        auto& row = value.GetDict();
        if (const auto* title = row.FindString("customTitle"); title && !title->empty()) row.Set("title", *title);
        row.Remove("customTitle"); row.Remove("lastViewedAt");
      }
      reply(true, base::Value(std::move(rows))); return;
    }
    if (method == "archiveNotice" && args.empty()) {
      reply(true, ArchiveNotice(profile->GetOriginalProfile())); return;
    }
    if (method == "archiveNoticeDone" && args.empty()) {
      profile->GetOriginalProfile()->GetPrefs()->SetDict(kArchiveNoticePref, base::DictValue().Set("state", "done"));
      profile->GetOriginalProfile()->GetPrefs()->CommitPendingWrite();
      reply(true, base::Value(true)); return;
    }
    if (method == "archiveClear" && args.empty()) {
      ResetArchiveGrace(); profile->GetOriginalProfile()->GetPrefs()->ClearPref(kArchiveEntriesPref);
      profile->GetOriginalProfile()->GetPrefs()->CommitPendingWrite(); reply(true, base::Value(true)); return;
    }
    if ((method == "archiveRestore" || method == "archiveForget") && args.size() == 1 && args[0].is_string()) {
      if (profile->IsOffTheRecord()) { reply(true, base::Value(false)); return; }
      auto rows = ArchiveEntries(profile); const auto& entry_id = args[0].GetString();
      auto found = std::ranges::find_if(rows, [&](const auto& item) { return *item.GetDict().FindString("id") == entry_id; });
      if (found == rows.end()) { reply(true, base::Value(false)); return; }
      const auto row = found->GetDict().Clone();
      if (method == "archiveRestore") {
        const GURL url(*row.FindString("url"));
        if (!url.SchemeIsHTTPOrHTTPS()) { reply(true, base::Value(false)); return; }
        auto* restored = chrome::AddAndReturnTabAt(browser, url, model->count(), true);
        if (!restored) { reply(true, base::Value(false)); return; }
        if (const auto* name = row.FindString("customTitle"); name && !name->empty()) RenameTab(browser, restored, *name);
      }
      // Keep another sweep's hidden, pending row intact while consuming this
      // visible entry. Removing one row must not replace an in-flight save.
      auto stored = profile->GetPrefs()->GetList(kArchiveEntriesPref).Clone();
      stored.EraseIf([&](const auto& item) { return item.is_dict() && item.GetDict().FindString("id") && *item.GetDict().FindString("id") == entry_id; });
      profile->GetPrefs()->SetList(kArchiveEntriesPref, std::move(stored)); profile->GetPrefs()->CommitPendingWrite();
      reply(true, base::Value(true)); return;
    }
    if (method == "clearHistory" && args.empty()) {
      // Electron's /clear empties the history list and nothing else, so this
      // expires every local visit through HistoryService rather than running
      // Chromium's wider Clear browsing data. A private window never clears
      // the regular profile's history, and the service is never resolved
      // through an off-the-record profile. Destructive: test only on a
      // disposable --user-data-dir, never the permanent prototype profile.
      auto* service = profile->IsOffTheRecord() ? nullptr
          : HistoryServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS);
      if (!service) {
        reply(false, base::Value("Clear history from a regular window."));
        return;
      }
      // Clearing history also forgets which bangs were used, as shipping's
      // /clear does.
      ResetArchiveGrace(); profile->GetPrefs()->ClearPref(kArchiveEntriesPref);
      profile->GetPrefs()->CommitPendingWrite();
      blanc::browser_api::bangs::ClearRecent(*profile->GetPrefs());
      blanc::browser_api::bang_icons::Service::ForProfile(profile)->Clear();
      service->ExpireHistoryBetween(
          /*restrict_urls=*/{}, /*restrict_app_id=*/std::nullopt, base::Time(),
          base::Time::Max(), /*user_initiated=*/true,
          base::BindOnce(&Handler::HistoryCleared, weak_factory_.GetWeakPtr(), id),
          &tracker_);
      return;
    }
    if (method == "extensionsList" || method == "extensionDetail" ||
        method == "setExtensionEnabled" || method == "fixExtension" ||
        method == "setExtensionPrivate" || method == "setExtensionSiteAccess" ||
        method == "removeExtension" || method == "applyTheme" || method == "removeTheme") {
      auto* original = profile->GetOriginalProfile();
      auto* tab = model->GetActiveWebContents();
      auto* frame = contents->GetPrimaryMainFrame();
      if (web_ui()->GetRenderFrameHost() != frame) {
        reply(false, base::Value("Open Extensions from the Island."));
        return;
      }
      if (method == "extensionsList" && args.empty()) {
        ListIslandExtensions(id, browser, original, tab);
        return;
      }
      const bool detail = method == "extensionDetail";
      const bool access = method == "setExtensionSiteAccess";
      const bool toggle = method == "setExtensionEnabled" || method == "setExtensionPrivate";
      const bool theme = method == "removeTheme" || method == "applyTheme";
      const bool remove = method == "removeExtension" || method == "removeTheme";
      if (method == "extensionsList" || args.size() != (access ? 4u : detail || toggle ? 2u : 1u) ||
          !args[0].is_string() || !ValidIslandExtensionId(args[0].GetString()) ||
          (toggle && !args[1].is_bool()) || (detail && !args[1].is_int()) ||
          (access && (!args[1].is_string() || !args[2].is_int() || !args[3].is_string()))) {
        reply(false, base::Value("Select an installed extension."));
        return;
      }
      if ((detail || access) && (!tab || sessions::SessionTabHelper::IdForTab(tab).id() !=
          args[access ? 2 : 1].GetInt())) {
        reply(false, base::Value("Select the extension again on the active tab."));
        return;
      }
      if (!detail && (ExtensionDialogPending() || !frame->ConsumeTransientUserActivation())) {
        reply(false, base::Value("Select the extension again."));
        return;
      }
      const std::string key = args[0].GetString();
      auto* registry = extensions::ExtensionRegistry::Get(original);
      scoped_refptr<const extensions::Extension> extension = registry->GetInstalledExtension(key);
      if (!extension || !IslandExtensionVisible(*extension) || (!detail && theme != extension->is_theme())) {
        reply(false, base::Value("This extension is no longer installed."));
        return;
      }
      IslandExtensionState state(original, *extension, tab);
      if (detail) {
        IslandExtensionDetail(id, original, *extension, std::move(state));
        return;
      }
      const std::string capability = remove ? "canRemove" : access ? "canChangeSiteAccess" :
          method == "setExtensionPrivate" ? "canAllowPrivate" : "canToggle";
      if (!state.capabilities.FindBool(capability).value_or(false)) {
        reply(false, base::Value(*state.capabilities.FindString(capability + "Reason")));
        return;
      }
      if (remove) {
        StartExtensionDialog(id, original, browser->GetWindow()->GetNativeWindow(), *extension, true);
        return;
      }
      if (method == "applyTheme") {
        auto* service = ThemeServiceFactory::GetForProfile(original);
        if (registry->disabled_extensions().Contains(key)) service->RevertToExtensionTheme(key);
        else service->SetTheme(extension.get());
      } else if (access) {
        const auto weak_self = weak_factory_.GetWeakPtr();
        WatchExtensionReloadPrompt();
        const bool changed = ChangeIslandSiteAccess(original, *extension, tab, state.site,
                                                    args[1].GetString(), args[3].GetString());
        if (!weak_self) return;
        if (!changed) {
          StopWatchingExtensionReloadPrompt();
          reply(false, base::Value("Choose site access again on the active page."));
          return;
        }
        // Allow time for icon loading. A prompt already shown has its own
        // widget observation and stays guarded until the user dismisses it.
        if (reload_prompt_shown_) {
          reload_prompt_timeout_.Start(FROM_HERE, base::Seconds(2),
              base::BindOnce(&Handler::StopWatchingExtensionReloadPrompt, weak_self));
        }
      } else if (method == "setExtensionPrivate") {
        // chrome/browser/extensions/extension_util.h
        extensions::util::SetIsIncognitoEnabled(key, original, args[1].GetBool());
      } else {
        const bool crashed = state.reason == "crashed";
        if (method == "fixExtension" && (state.on || (!crashed && state.reason != "permissions"))) {
          reply(false, base::Value("See this extension in Chrome."));
          return;
        }
        const bool enable = method == "fixExtension" || args[1].GetBool();
        if (enable && crashed) {
          // Terminated extensions are already enabled in prefs. The canToggle
          // check above includes UserMayLoad for this reload.
          // extensions/browser/extension_registrar.h
          extensions::ExtensionRegistrar::Get(original)->ReloadExtension(key);
        } else if (enable && !state.on) {
          StartExtensionDialog(id, original, browser->GetWindow()->GetNativeWindow(), *extension, false);
          return;
        } else if (!enable && (state.on || crashed)) {
          if (crashed && extensions::ExtensionSystem::Get(original)->management_policy()
                             ->MustRemainEnabled(extension.get(), nullptr)) {
            reply(false, base::Value("Your organization manages this setting."));
            return;
          }
          // extensions/browser/extension_registrar.h
          extensions::ExtensionRegistrar::Get(original)->DisableExtension(
              key, {extensions::disable_reason::DISABLE_USER_ACTION});
        }
      }
      reply(true, base::Value(base::DictValue().Set("done", true)));
      return;
    }
    if (method == "extensions" && args.empty()) {
      auto* container = BrowserView::GetBrowserViewForBrowser(browser)
                            ->toolbar()->extensions_container_for_testing();
      base::ListValue items;
      auto* active = model->GetActiveWebContents();
      if (container && active) {
        auto* actions = container->GetToolbarViewModel();
        for (const auto& action_id : actions->GetAllActionIds()) {
          auto* action = actions->GetActionModelForId(action_id);
          if (!action) continue;
          const auto icon = action->GetIcon(active, gfx::Size(16, 16));
          items.Append(base::DictValue().Set("id", action_id)
              .Set("name", base::UTF16ToUTF8(action->GetActionName()))
              .Set("title", base::UTF16ToUTF8(action->GetTooltip(active)))
              .Set("enabled", action->IsEnabled(active))
              .Set("icon", icon.IsImage() && !icon.GetImage().IsEmpty()
                  ? webui::GetBitmapDataUrl(icon.GetImage().AsImageSkia().GetRepresentation(2.0f).GetBitmap()) : ""));
        }
      }
      if (!profile->IsOffTheRecord()) {
        const auto installed = extensions::ExtensionRegistry::Get(profile)->GenerateInstalledExtensionsSet();
        const auto active_theme = ThemeServiceFactory::GetForProfile(profile)->GetThemeID();
        for (const auto& theme : installed) {
          if (!theme->is_theme()) continue;
          items.Append(base::DictValue().Set("id", theme->id()).Set("name", theme->name())
              .Set("theme", true).Set("active", theme->id() == active_theme)
              .Set("enabled", true).Set("icon", ""));
        }
      }
      reply(true, base::Value(base::DictValue().Set("items", std::move(items))
          .Set("tabId", active ? sessions::SessionTabHelper::IdForTab(active).id() : -1)));
      return;
    }
    if ((method == "extensionAction" || method == "extensionContextMenu") && args.size() == 2 &&
        args[0].is_string() && args[1].is_int()) {
      auto* active = model->GetActiveWebContents();
      auto* original = profile->GetOriginalProfile();
      auto* registry = extensions::ExtensionRegistry::Get(original);
      const auto* installed = registry->GetInstalledExtension(args[0].GetString());
      if (web_ui()->GetRenderFrameHost() != contents->GetPrimaryMainFrame() ||
          !ValidIslandExtensionId(args[0].GetString()) || !installed || installed->is_theme() ||
          !IslandExtensionVisible(*installed) || ExtensionDialogPending() ||
          !active || sessions::SessionTabHelper::IdForTab(active).id() != args[1].GetInt() ||
          !contents->GetPrimaryMainFrame()->ConsumeTransientUserActivation()) {
        reply(false, base::Value("Select the extension again on the active tab."));
        return;
      }
      if (!registry->enabled_extensions().Contains(installed->id())) {
        reply(false, base::Value("Turn the extension on first."));
        return;
      }
      if (!extensions::ExtensionSystem::Get(original)->management_policy()->UserMayLoad(installed)) {
        reply(false, base::Value("Your organization manages this setting."));
        return;
      }
#if BUILDFLAG(IS_MAC)
      const auto weak_owner = owner->GetWeakPtr();
      const auto weak_tab = active->GetWeakPtr();
      if (method == "extensionAction") {
        // close(false) and the two frames in extensions.js expose the anchor
        // but leave the Island WebView focused. Give Views the page to restore
        // before the popup takes the keyboard, including with a glass window.
        ActivateBrowserWindow(owner);
        if (weak_owner && weak_tab && WindowActive(owner) &&
            model->GetActiveWebContents() == active)
          active->Focus();
        // Focus can run observers. Resolve the action only after the handoff.
        if (!weak_owner) return;
        if (!weak_tab || model->GetActiveWebContents() != active) {
          reply(false, base::Value("Select the extension again on the active tab."));
          return;
        }
      }
#endif
      auto* container = BrowserView::GetBrowserViewForBrowser(browser)
                            ->toolbar()->extensions_container_for_testing();
      auto* action = container ? container->GetToolbarViewModel()
          ->GetActionModelForId(args[0].GetString()) : nullptr;
      if (!action || (method == "extensionAction" && !action->IsEnabled(active)) ||
          (method == "extensionContextMenu" && !container->GetViewForId(args[0].GetString()))) {
        reply(false, base::Value("This extension is unavailable on the current page."));
        return;
      }
      if (method == "extensionContextMenu") {
        // Prototype branding only; Chromium still owns command policy and confirmation.
        ui::ResourceBundle::GetSharedInstance().OverrideLocaleStringResource(
            IDS_EXTENSIONS_UNINSTALL, u"Remove from Blanc");
        if (extension_menu_runner_ && extension_menu_runner_->IsRunning()) {
          reply(false, base::Value("An extension menu is already open."));
          return;
        }
        auto* menu_registry = extensions::ExtensionRegistry::Get(profile);
        const auto* extension = menu_registry->enabled_extensions().GetByID(args[0].GetString());
        if (!extension) {
          reply(false, base::Value(menu_registry->GetInstalledExtension(args[0].GetString())
              ? "Turn the extension on first." : "This extension is no longer installed."));
          return;
        }
        extension_menu_runner_.reset();
        extension_menu_adapter_.reset();
        extension_menu_ = std::make_unique<IslandExtensionMenu>(
            extension, browser,
            ToolbarActionsModel::Get(profile)->IsActionPinned(args[0].GetString()),
            base::BindRepeating(&Handler::ExtensionMenuClosed,
                                weak_factory_.GetWeakPtr(), id));
        extension_menu_adapter_ = std::make_unique<views::MenuModelAdapter>(extension_menu_.get());
        extension_menu_runner_ = std::make_unique<views::MenuRunner>(
            extension_menu_adapter_->CreateMenu(), views::MenuRunner::CONTEXT_MENU);
        extension_menu_runner_->RunMenuAt(
            BrowserView::GetBrowserViewForBrowser(browser)->GetWidget(), nullptr,
            gfx::Rect(display::Screen::Get()->GetCursorScreenPoint(), gfx::Size()),
            views::MenuAnchorPosition::kTopLeft, ui::mojom::MenuSourceType::kNone);
        return;
      }
      reply(true, base::Value());
      // Use Chromium's user-action path: activeTab grants, onClicked, popup,
      // side-panel behavior and permissions remain owned by Chromium.
#if BUILDFLAG(IS_MAC)
      const bool popup_was_open = weak_owner && weak_owner->extension_popup;
#endif
      action->ExecuteUserAction(ToolbarActionViewModel::InvocationSource::kMenuEntry);
#if BUILDFLAG(IS_MAC)
      // ExtensionActionDelegateDesktop sets the popup owner synchronously,
      // even when the bubble waits for layout. Leave an existing popup's
      // focus destination alone.
      if (!popup_was_open && weak_owner && weak_owner->extension_popup)
        weak_owner->extension_popup_return_tab = weak_tab;
#endif
      return;
    }
    // Rail hover previews (fork): a tab's picture for the card, the one tab
    // whose new pictures the card follows, and the list card's click area.
    if (method == "tabThumbnail" && args.size() == 1 && args[0].is_int()) {
      auto* page = TabById(model, args[0].GetInt());
      auto* helper = ThumbnailHelperFor(page);
      if (!helper) {
        reply(true, ThumbnailReply(nullptr));
        return;
      }
      auto thumbnail = helper->thumbnail();
      // A quiet tab answers with whatever picture Chromium kept; subscribing
      // would load a tab restored but never shown. A tab with a picture
      // answers at once (the watch brings a newer one).
      if (TabAsleep(page) || thumbnail->has_data()) {
        reply(true, ThumbnailReply(thumbnail->data()));
        return;
      }
      auto subscription = thumbnail->Subscribe();
      subscription->SetCompressedImageCallback(base::BindRepeating(
          [](base::WeakPtr<Handler> handler, std::string request, ThumbnailImage::CompressedThumbnailData data) {
            base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
                base::BindOnce(&Handler::FinishThumbnailRequest, handler, request, data));
          }, weak_factory_.GetWeakPtr(), id));
      thumbnail_requests_[id] = std::move(subscription);
      thumbnail->RequestCompressedThumbnailData();
      // No picture within 300ms: the card keeps its placeholder.
      base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
          base::BindOnce(&Handler::FinishThumbnailRequest, weak_factory_.GetWeakPtr(), id,
              ThumbnailImage::CompressedThumbnailData()), base::Milliseconds(300));
      return;
    }
    // Pictures ahead of time (owner, 2026-11-14): one picture of a background
    // tab that finished loading, so its first rail card never waits. Chromium
    // draws a hidden tab only while its thumbnail is observed; the
    // subscription ends with the first picture, or after 5s.
    if (method == "warmThumbnail" && args.size() == 1 && args[0].is_int()) {
      const int tab_id = args[0].GetInt();
      auto* page = TabById(model, tab_id);
      auto* helper = ThumbnailHelperFor(page);
      if (!helper || TabAsleep(page) || thumbnail_warms_.contains(tab_id)) {
        reply(true, base::Value(false));
        return;
      }
      auto thumbnail = helper->thumbnail();
      if (thumbnail->has_data()) {
        reply(true, base::Value(true));
        return;
      }
      if (thumbnail_warms_.size() >= kMaxThumbnailWarms) {
        reply(true, base::Value(false));
        return;
      }
      auto subscription = thumbnail->Subscribe();
      subscription->SetCompressedImageCallback(base::BindRepeating(
          [](base::WeakPtr<Handler> handler, int warmed, ThumbnailImage::CompressedThumbnailData) {
            base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
                base::BindOnce(&Handler::EndThumbnailWarm, handler, warmed));
          }, weak_factory_.GetWeakPtr(), tab_id));
      thumbnail_warms_[tab_id] = std::move(subscription);
      thumbnail->RequestCompressedThumbnailData();
      base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
          base::BindOnce(&Handler::EndThumbnailWarm, weak_factory_.GetWeakPtr(), tab_id),
          base::Seconds(5));
      reply(true, base::Value(true));
      return;
    }
    if (method == "watchThumbnail" && args.size() == 1 && args[0].is_int()) {
      owner->thumbnail_watch.reset();
      owner->thumbnail_watch_tab = -1;
      auto* page = TabById(model, args[0].GetInt());
      auto* helper = ThumbnailHelperFor(page);
      if (!helper || TabAsleep(page)) {
        reply(true, base::Value(false));
        return;
      }
      const int tab_id = args[0].GetInt();
      owner->thumbnail_watch = helper->thumbnail()->Subscribe();
      owner->thumbnail_watch_tab = tab_id;
      owner->thumbnail_watch->SetCompressedImageCallback(base::BindRepeating(
          [](base::WeakPtr<Owner> watcher, int watched, ThumbnailImage::CompressedThumbnailData data) {
            if (watcher) watcher->PublishThumbnail(watched, ThumbnailDataUrl(data));
          }, owner->GetWeakPtr(), tab_id));
      helper->thumbnail()->RequestCompressedThumbnailData();
      reply(true, base::Value(true));
      return;
    }
    if (method == "unwatchThumbnail" && args.empty()) {
      owner->thumbnail_watch.reset();
      owner->thumbnail_watch_tab = -1;
      reply(true, base::Value(true));
      return;
    }
    if (method == "railCardsShown" && args.size() == 1 && args[0].is_bool()) {
      owner->rail_cards_shown = args[0].GetBool();
      reply(true, base::Value(true));
      return;
    }
    if (method == "hoverCardBounds" && args.size() == 4 &&
        std::ranges::all_of(args, [](const auto& v) { return v.is_int(); })) {
      owner->hover_card_bounds = gfx::Rect(args[0].GetInt(), args[1].GetInt(),
          std::max(0, args[2].GetInt()), std::max(0, args[3].GetInt()));
      reply(true, base::Value(true));
      return;
    }
    if (method == "bandColor" && args.size() == 1 && args[0].is_string()) {
      const std::string& hex = args[0].GetString();
      uint32_t rgb = 0;
      if (hex.size() != 7 || hex[0] != '#' || !base::HexStringToUInt(std::string_view(hex).substr(1), &rgb)) {
        reply(false, base::Value("bandColor: #rrggbb"));
        return;
      }
      const SkColor color = SkColorSetA(rgb, SK_AlphaOPAQUE);
      const bool changed = owner->band_color != color;
      owner->band_color = color;
#if BUILDFLAG(IS_MAC)
      if (changed && owner->band_under.view() && BrowserViewFor(owner))
        BrowserViewFor(owner)->InvalidateLayout();
#endif
      // Restyle the infobars showing now; new ones read the color as they theme.
      // Each bar directly: on Windows the color arrives after the bars theme,
      // and Widget::ThemeChanged() didn't reach them again (2026-11-21).
      auto* browser_view = BrowserView::GetBrowserViewForBrowser(owner->browser);
      if (changed && browser_view && browser_view->infobar_container() &&
          browser_view->GetWidget()) {
        for (views::View* child : browser_view->infobar_container()->children()) {
          if (auto* infobar = views::AsViewClass<InfoBarView>(child)) infobar->OnThemeChanged();
        }
      }
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
      if (changed && browser_view && browser_view->GetWidget()) RepaintWindowButtons(browser_view);
#endif
      reply(true, base::Value(true));
      return;
    }
#if BUILDFLAG(IS_MAC)
    if (method == "glassSurfaces" && owner->glass && args.size() == 4 &&
        args[0].is_list() && args[1].is_int() && args[2].is_bool() && args[3].is_int() &&
        web_ui()->GetRenderFrameHost() == contents->GetPrimaryMainFrame()) {
      const double zoom = blink::ZoomLevelToZoomFactor(
          content::HostZoomMap::GetZoomLevel(contents));
      gfx::Point origin;
      views::View::ConvertPointToWidget(owner->view, &origin);
      const bool dark = args[2].GetBool();
      SetIslandGlassTone(owner, dark);
      owner->glass->SetSurfaces(args[0].GetList(), args[1].GetInt(),
                                dark, zoom, origin.OffsetFromOrigin(), args[3].GetInt() * zoom);
      reply(true, base::Value());
      return;
    }
#endif
    if (method == "pillBounds" && args.size() == 4 &&
        std::ranges::all_of(args, [](const auto& v) { return v.is_int(); })) {
      owner->pill_bounds = gfx::Rect(args[0].GetInt(), args[1].GetInt(),
          std::max(0, args[2].GetInt()), std::max(0, args[3].GetInt()));
      reply(true, base::Value());
      return;
    }
    if (method == "downloadsButtonBounds" && args.size() == 4 &&
        std::ranges::all_of(args, [](const auto& v) { return v.is_int(); })) {
      owner->downloads_button_bounds = gfx::Rect(args[0].GetInt(), args[1].GetInt(),
          std::max(0, args[2].GetInt()), std::max(0, args[3].GetInt()));
      if (BrowserViewFor(owner)) BrowserViewFor(owner)->InvalidateLayout();
      reply(true, base::Value());
      return;
    }
    if (method == "menuButtonBounds" && args.size() == 4 &&
        std::ranges::all_of(args, [](const auto& v) { return v.is_int(); })) {
      owner->menu_button_bounds = gfx::Rect(args[0].GetInt(), args[1].GetInt(),
          std::max(0, args[2].GetInt()), std::max(0, args[3].GetInt()));
      reply(true, base::Value());
      return;
    }
    if (method == "geometry" && (args.size() == 8 || args.size() == 10 || args.size() == 11) &&
        std::ranges::all_of(args, [](const auto& v) { return v.is_int(); })) {
      if (args.size() == 11) owner->geometry_width = args[10].GetInt();
      const auto previous_corner_widths = owner->split_corner_widths;
      if (args.size() >= 10) {
        for (int i = 0; i < 2; ++i)
          owner->split_corner_widths[i] = std::clamp(args[8 + i].GetInt(), 36, 240);
      }
      owner->extension_bounds = gfx::Rect(args[0].GetInt(), args[1].GetInt(),
          std::max(0, args[2].GetInt()), std::max(0, args[3].GetInt()));
      owner->interactive_bounds = gfx::Rect(args[4].GetInt(), args[5].GetInt(),
          std::max(0, args[6].GetInt()), std::max(0, args[7].GetInt()));
      if (auto* browser_view = BrowserViewFor(owner)) {
        // BrowserView can reuse the same page bounds. Refresh the corner
        // labels and hit regions even when the divider hasn't moved.
        if (previous_corner_widths != owner->split_corner_widths)
          browser_view->multi_contents_view()->InvalidateLayout();
        browser_view->InvalidateLayout();
      }
      reply(true, base::Value());
      return;
    }
    // The swell changed without a page move (host.js armPagePointer): the
    // next page move goes to the host wherever it lands, so the swell can rest.
    if (method == "armIslandPointer" && args.empty()) {
      ArmIslandPointer(owner);
      reply(true, base::Value());
      return;
    }
    // The approach swell on the extension slot, measured by the host
    // (host.js syncExtensionsSwell): its growth and its move, which the
    // native buttons over the slot take as a transform.
    if (method == "extensionsSwell" && args.size() == 3 &&
        std::ranges::all_of(args, [](const auto& v) { return v.is_int() || v.is_double(); })) {
      const double scale = args[0].GetDouble(), dx = args[1].GetDouble(), dy = args[2].GetDouble();
      if (!blanc::island_proximity::ValidSwell(scale, dx, dy)) {
        reply(false, base::Value("Not a swell."));
        return;
      }
      owner->extensions_swell_scale = scale;
      owner->extensions_swell_dx = dx;
      owner->extensions_swell_dy = dy;
      auto* browser_view = BrowserViewFor(owner);
      if (auto* extensions = browser_view && browser_view->toolbar()
              ? browser_view->toolbar()->extensions_container_for_testing() : nullptr)
        SetExtensionsPillOffset(owner, extensions);
      reply(true, base::Value());
      return;
    }
    // /invite (shipping's inviteFriend): its prefilled email in the person's
    // mail app, or, with no mail app, the invite on the clipboard. Under
    // --blanc-test nothing launches, as typed hand-offs are only recorded.
    if (method == "inviteFriend" && args.size() == 2 && args[0].is_string() && args[1].is_string() &&
        args[0].GetString().size() <= 8192 && args[1].GetString().size() <= 8192) {
      const GURL mailto(args[0].GetString());
      if (!mailto.is_valid() || !mailto.SchemeIs("mailto") || !args[0].GetString().starts_with("mailto:?subject=")) {
        reply(false, base::Value("Not an invite email."));
        return;
      }
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
      if (blanc::BlancTestLaunch()) {
        if (InviteMailAppForTest()) {
          InviteHandoffsForTest().Append(args[0].GetString());
          reply(true, base::Value("mail"));
        } else {
          WriteClipboardText(base::UTF8ToUTF16(args[1].GetString()));
          reply(true, base::Value("copied"));
        }
        return;
      }
#endif
      if (!shell_integration::GetApplicationNameForScheme(mailto).empty()) {
        platform_util::OpenExternal(mailto);
        reply(true, base::Value("mail"));
        return;
      }
      WriteClipboardText(base::UTF8ToUTF16(args[1].GetString()));
      reply(true, base::Value("copied"));
      return;
    }
    // Auto-hide's floating pill: its frame, and whether it shows.
    if (method == "floatFrame" && args.size() == 5 && args[0].is_bool() &&
        std::all_of(args.begin() + 1, args.end(), [](const auto& v) { return v.is_int(); })) {
      owner->float_frame = IslandFloating(owner)
          ? gfx::Rect(args[1].GetInt(), args[2].GetInt(), std::max(0, args[3].GetInt()), std::max(0, args[4].GetInt()))
          : gfx::Rect();
      owner->float_bounds = args[0].GetBool() ? owner->float_frame : gfx::Rect();
      if (BrowserViewFor(owner)) BrowserViewFor(owner)->InvalidateLayout();
      reply(true, base::Value());
      return;
    }
    if (method == "settingsSheet" && !args.empty() && args[0].is_string()) {
      const std::string& op = args[0].GetString();
      const auto rect_from = [&](size_t first) -> std::optional<gfx::Rect> {
        if (args.size() != first + 4) return std::nullopt;
        for (size_t i = first; i < first + 4; ++i) if (!args[i].is_int()) return std::nullopt;
        const int width = args[first + 2].GetInt(), height = args[first + 3].GetInt();
        if (width < 0 || height < 0 || width > 20000 || height > 20000) return std::nullopt;
        return gfx::Rect(args[first].GetInt(), args[first + 1].GetInt(), width, height);
      };
      if (op == "hide" && args.size() == 1) {
        HideSettingsSheet(owner);
        FirstLaunchSheetClosed(owner->session_id);
        reply(true, base::Value());
        return;
      }
      if (op == "bounds") {
        const auto rect = rect_from(1);
        if (!rect) { reply(false, base::Value("Bad settings sheet bounds.")); return; }
        PlaceSettingsSheet(owner, *rect);
        reply(true, base::Value());
        return;
      }
      if (op == "show" && args.size() == 6 && args[1].is_string()) {
        const auto url = SettingsSheetURL(args[1].GetString());
        const auto rect = rect_from(2);
        if (!url || !rect) { reply(false, base::Value("Bad settings sheet request.")); return; }
        ShowSettingsSheet(owner, *url, *rect);
        reply(true, base::Value());
        return;
      }
      reply(false, base::Value("Bad settings sheet request."));
      return;
    }
    if (method == "focusIsland" && args.empty()) {
      ActivateIslandWindow(owner);
      owner->view->GetWebContents()->Focus();
      reply(true, base::Value()); return;
    }
    if (method == "sampleIslandCursor" && args.empty()) {
      const auto geometry = RevealGeometryFor(owner);
      const auto point = SampledCursor(owner, geometry);
      if (!point) { reply(true, base::Value()); return; }
      const auto host_bounds = owner->view->GetBoundsInScreen();
      const double zoom = blink::ZoomLevelToZoomFactor(
          content::HostZoomMap::GetZoomLevel(owner->view->GetWebContents()));
      reply(true, base::Value(base::DictValue()
          .Set("x", (point->x + geometry.content.x() - host_bounds.x()) / zoom)
          .Set("y", (point->y + geometry.content.y() - host_bounds.y()) / zoom)));
      return;
    }
    if (method == "focusPage" && args.empty()) {
      // Escape and outside clicks hand focus back to the page, as Electron's
      // hideOverlay does, instead of parking it in the hidden overlay.
      ActivateBrowserWindow(owner);
      if (auto* active = model->GetActiveWebContents()) active->Focus();
      reply(true, base::Value());
      return;
    }
    if (method == "rail" && args.size() == 2 && args[0].is_bool() && args[1].is_int()) {
      owner->vertical = args[0].GetBool();
      owner->rail_width = std::clamp(args[1].GetInt(), 200, 360);
      if (BrowserViewFor(owner)) BrowserViewFor(owner)->InvalidateLayout();
      reply(true, base::Value(owner->rail_width)); return;
    }
    // The permission prompt frame's Allow or Block (host.js, F13).
    if (method == "respondPermission" && args.size() == 2 && args[0].is_int() && args[1].is_bool()) {
      reply(true, base::Value(AnswerPermissionPrompt(args[0].GetInt(), args[1].GetBool())));
      return;
    }
    if (method == "height" && (args.size() == 1 || (args.size() == 2 && args[1].is_bool())) &&
        args[0].is_int()) {
      // LayoutIsland bounds this requested height to the real window. The
      // summoned palette needs its scrim to reach below the 640px panel.
      // A surface takes focus; room for a tip under the strip (false) does not.
      const bool surface = args.size() == 1 || args[1].GetBool();
      owner->height = std::clamp(args[0].GetInt(), owner->strip_height, 10000);
      if (BrowserViewFor(owner)) BrowserViewFor(owner)->InvalidateLayout();
      if (owner->height > owner->strip_height && surface) AutoHideSurfaceOpened(owner);
      if (owner->height > owner->strip_height && surface) {
        ActivateIslandWindow(owner);
        owner->view->RequestFocus();
        contents->Focus();
      }
      reply(true, base::Value());
      return;
    }
    if (method == "createTab" &&
        (args.size() == 1 || (args.size() == 2 && args[1].is_bool()) ||
         (args.size() == 3 && args[1].is_bool() && args[2].is_bool())) &&
        args[0].is_string()) {
      const GURL url(args[0].GetString());
      const bool make_private = args.size() >= 2 && args[1].GetBool();
      // The Island's own blank New Tab asks to reuse (#1505), as shipping's
      // createTab(null) does; other callers always get a new tab.
      const bool reuse = args.size() == 3 && args[2].GetBool();
      if (!url.SchemeIsHTTPOrHTTPS() && !url.IsAboutBlank() && url != GURL("chrome://newtab/") &&
          url != GURL("chrome://extensions/") && !IsExtensionSettingsRoute(args[0].GetString()) &&
          url != GURL("chrome://settings/") &&
          url != GURL("chrome://downloads/") &&
          url != GURL("chrome://bookmarks/") &&
          url != GURL("chrome://history/") &&
          // Mahjong and Blanc Canvas are ordinary tabs, with or without query params.
          !(url.SchemeIs("chrome") && url.host() == "blanc-prototype" &&
            (url.path() == "/pages/mahjong.html" || url.path() == "/pages/paint.html"))) {
        reply(false, base::Value("Unsupported prototype destination."));
        return;
      }
      const uint64_t start_epoch = owner->search_selection_epoch;
      const auto weak_owner = owner->GetWeakPtr();
      const auto weak_self = weak_factory_.GetWeakPtr();
      const auto weak_browser = browser->GetWeakPtr();
      CreatedSearchTabCapture capture(model, model->GetActiveWebContents());
      // A private tab (D1) is born in the window profile's private profile.
      if (make_private && browser->GetProfile()->IsOffTheRecord()) {
        reply(false, base::Value("This window is already private.")); return;
      }
      // A blank New Tab goes to an unused Start Page when there is one
      // (#1505); the host opens the Island itself when it was asked to.
      if (reuse && url == GURL("chrome://newtab/")) {
        if (auto* reused = ReuseNewTab(browser, make_private, /*open_island=*/false)) {
          base::DictValue result; result.Set("status", "switched");
          result.Set("tabId", sessions::SessionTabHelper::IdForTab(reused).id());
          reply(true, base::Value(std::move(result)));
          return;
        }
      }
      // Utility pages open in the sheet, and re-invoking the shown one closes
      // it (shipping's createTab routes them through showUtilityPage).
      if (!make_private) {
        if (const auto page = UtilityPageFor(url); page && OpenUtilitySheet(browser, page->first, page->second)) {
          reply(true, base::Value(base::DictValue().Set("status", "sheet")));
          return;
        }
      }
      auto* returned = make_private ? NewPrivateTab(browser, url) : chrome::AddAndReturnTabAt(browser, url, -1, true);
      if (!weak_self || !weak_browser || !weak_owner) return;
      auto created = capture.Match(returned);
      if (!created || weak_owner->search_selection_epoch != start_epoch + 1) {
        reply(false, base::Value("The new tab could not be opened.")); return;
      }
      base::DictValue result; result.Set("status", "created");
      result.Set("tabId", sessions::SessionTabHelper::IdForTab(created.get()).id());
      result.Set("selectionEpoch", base::NumberToString(weak_owner->search_selection_epoch));
      reply(true, base::Value(std::move(result)));
      return;
    }
    // Group-level commands name a group, not a tab. Group ids are
    // TabGroupId::ToString() values from the snapshot; a stale or foreign id
    // finds nothing and is a no-op, like Electron's per-window group lookup.
    if ((method == "focusGroup" || method == "toggleGroupCollapsed" ||
         method == "closeGroup" || method == "reorderGroup" ||
         method == "renameGroup" || method == "setGroupColor" ||
         method == "newTabInGroup" || method == "ungroupGroup" ||
         method == "moveGroupToNewWindow") &&
        !args.empty() && args[0].is_string()) {
      const auto group = FindGroup(model, args[0].GetString());
      if (!group) {
        reply(true, base::Value(false));
        return;
      }
      if (method == "closeGroup") {
        // The Glance tab only joined this group to sit beside its main page:
        // it goes back first, and becomes the current tab if the group held
        // the main page and it didn't belong here.
        if (owner->glance_main >= 0 && owner->glance_origin_group != group) {
          content::WebContents* reference = nullptr;
          bool main_in_group = false;
          for (int i = 0; i < model->count(); ++i) {
            const int tab_id = sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id();
            if (tab_id == owner->glance_reference) reference = model->GetWebContentsAt(i);
            if (tab_id == owner->glance_main) main_in_group = model->GetTabGroupForTab(i) == group;
          }
          if (main_in_group) EndGlance(owner, reference);
        }
      }
      const auto* visuals = GroupVisuals(model, *group);
      const gfx::Range range = model->group_model()->GetTabGroup(*group)->ListTabs();
      if (method == "renameGroup" && args.size() == 2 && args[1].is_string() && visuals) {
        const auto name = GroupName(args[1].GetString());
        bool duplicate = false;
        for (const auto& other : GroupsInOrder(model)) {
          const auto* data = GroupVisuals(model, other);
          if (other != *group && data && base::i18n::ToLower(data->title()) == base::i18n::ToLower(name)) duplicate = true;
        }
        if (name.empty() || duplicate) {
          reply(true, base::Value(base::DictValue().Set("ok", false).Set("error", duplicate ? "duplicate" : "empty")));
          return;
        }
        model->ChangeTabGroupVisuals(*group, tab_groups::TabGroupVisualData(name, visuals->color(), visuals->is_collapsed()));
        reply(true, base::Value(base::DictValue().Set("ok", true)));
        return;
      }
      if (method == "setGroupColor" && args.size() == 2 && visuals && (args[1].is_string() || args[1].is_none())) {
        auto color = kGroupColor;
        const std::string requested = args[1].is_string() ? args[1].GetString() : "";
        bool found = requested.empty();
        for (int i = 0; i <= 8; ++i) {
          const auto candidate = static_cast<tab_groups::TabGroupColorId>(i);
          if (requested == GroupColor(candidate)) { color = candidate; found = true; }
        }
        if (!found) { reply(false, base::Value("Unknown group color.")); return; }
        model->ChangeTabGroupVisuals(*group, tab_groups::TabGroupVisualData(visuals->title(), color, visuals->is_collapsed()));
        reply(true, base::Value(true));
        return;
      }
      if (method == "newTabInGroup" && args.size() == 1) {
        chrome::AddTabAt(browser, GURL("chrome://newtab/"), static_cast<int>(range.end()), true);
        AddToPinnedGroup(model, {model->active_index()}, *group);
        reply(true, base::Value(true));
        return;
      }
      if (method == "ungroupGroup" && args.size() == 1) {
        std::vector<int> indices;
        for (unsigned i = range.start(); i < range.end(); ++i) indices.push_back(static_cast<int>(i));
        RemovePinnedGroup(model, indices);
        reply(true, base::Value(true));
        return;
      }
      if (method == "moveGroupToNewWindow" && args.size() == 1) {
        if (static_cast<int>(range.length()) == model->count()) { reply(true, base::Value(false)); return; }
        chrome::MoveGroupToNewWindow(browser, *group);
        reply(true, base::Value(true));
        return;
      }
      if (method == "focusGroup" && args.size() == 1) {
        // Electron's focusGroup: unfold, then activate the group's first tab.
        if (visuals && visuals->is_collapsed()) {
          model->ChangeTabGroupVisuals(*group, tab_groups::TabGroupVisualData(
              visuals->title(), visuals->color(), /*is_collapsed=*/false));
        }
        model->ActivateTabAt(static_cast<int>(range.start()));
        reply(true, base::Value(true));
        return;
      }
      if (method == "toggleGroupCollapsed" && args.size() == 1 && visuals) {
        // Folding is panel state, as in Electron: the model flag only, never
        // Chromium's tab-strip collapse handler (which would move activation).
        model->ChangeTabGroupVisuals(*group, tab_groups::TabGroupVisualData(
            visuals->title(), visuals->color(), !visuals->is_collapsed()));
        reply(true, base::Value(true));
        return;
      }
      if (method == "closeGroup" && args.size() == 1) {
        // Closing every tab of the window would close the window; keep it,
        // like closeTab and Electron's closeGroup, with a fresh new tab.
        if (static_cast<int>(range.length()) == model->count())
          chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, true);
        model->CloseAllTabsInGroup(*group);
        reply(true, base::Value(true));
        return;
      }
      if (method == "reorderGroup" && args.size() == 2 &&
          (args[1].is_string() || args[1].is_none())) {
        // Electron's resolveGroupReorder: land before another group, or at
        // the end with null. Groups are contiguous runs of unpinned tabs.
        const int size = static_cast<int>(range.length());
        int to = model->count() - size;
        if (args[1].is_string()) {
          const auto before = FindGroup(model, args[1].GetString());
          if (!before) {
            reply(true, base::Value(false));
            return;
          }
          if (*before == *group) {
            reply(true, base::Value(true));
            return;
          }
          const int b = static_cast<int>(
              model->group_model()->GetTabGroup(*before)->ListTabs().start());
          to = b > static_cast<int>(range.start()) ? b - size : b;
        }
        if (to != static_cast<int>(range.start())) model->MoveGroupTo(*group, to);
        reply(true, base::Value(true));
        return;
      }
      reply(false, base::Value("Unexpected group request."));
      return;
    }
    if (method == "batchTabsMenuState" && args.size() == 1 && args[0].is_list()) {
      const auto pages = BatchPages(model, args[0].GetList());
      const bool can_mutate = !pages.empty() && !owner->space_busy && !owner->space_expected;
      const bool can_place = can_mutate &&
          std::ranges::all_of(pages, [&](auto* page) { return CanMoveTabToSpace(model, model->GetIndexOfWebContents(page), true); });
      const bool can_move = can_mutate &&
          std::ranges::all_of(pages, [&](auto* page) { return CanPlaceBatchTab(model, model->GetIndexOfWebContents(page)); });
      const bool can_group = can_move && model->SupportsTabGroups() &&
          std::ranges::none_of(pages, [&](auto* page) { return TabPinned(model, model->GetIndexOfWebContents(page)); });
      reply(true, base::Value(base::DictValue().Set("canPlace", can_place).Set("canGroup", can_group)
          .Set("canMutate", can_mutate).Set("canMove", can_move)
          .Set("canQuiet", std::ranges::any_of(pages, [&](auto* page) { return QuietAllowed(browser, page); }))
          .Set("canReload", !pages.empty()).Set("canCopy", std::ranges::any_of(pages, [](auto* page) {
            const auto& url = page->GetLastCommittedURL(); return url.SchemeIsHTTPOrHTTPS() || url.SchemeIsFile();
          })))); return;
    }
    // Memory-only batch mutations run in one native turn, after resolving
    // every member. The host broadcasts the resulting snapshot once.
    if (method == "batchTabsAction" && args.size() == 3 && args[0].is_list() &&
        args[1].is_string() && (args[2].is_string() || args[2].is_none())) {
      auto pages = BatchPages(model, args[0].GetList());
      if (pages.empty() || owner->space_busy || owner->space_expected) { reply(true, base::Value(false)); return; }
      const auto& action = args[1].GetString();
      if (action == "close") {
        if (!split_closes_.empty()) {reply(true, base::Value(false)); return;}
        const auto batch = base::Uuid::GenerateRandomV4().AsLowercaseString();
        auto* active = model->GetActiveWebContents();
        if (pages.size() == static_cast<size_t>(model->count())) chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, false);
        ui::ListSelectionModel selection;
        auto& pending = split_closes_[id];
        pending.browser = browser->GetWeakPtr();
        for (size_t order = 0; order < pages.size(); ++order) {
          auto* page = pages[order]; const int at = model->GetIndexOfWebContents(page);
          if (!blanc::private_tabs::IsPrivateTab(page))
            page->SetUserData(kClosedBatchKey, std::make_unique<ClosedBatchData>(batch, order, page == active));
          pending.tabs.push_back(sessions::SessionTabHelper::IdForTab(page).id());
          pending.watches.push_back(std::make_unique<SplitCloseWatch>(page, TabPinned(model, at),
              base::BindRepeating(&Handler::SplitCloseCancelled, weak_factory_.GetWeakPtr(), id)));
          selection.AddIndexToSelection(at);
        }
        selection.set_active(model->GetIndexOfWebContents(std::ranges::contains(pages, active) ? active : pages.front()));
        selection.set_anchor(selection.active());
        model->SetSelectionFromModel(selection);
        model->CloseSelectedTabs();
        base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
            base::BindOnce(&Handler::CheckSplitClose, weak_factory_.GetWeakPtr(), id));
        return;
      }

      if (action == "new-window") {
        const auto rows = SpaceBatchRows(model, args[0].GetList(), true);
        if (!rows || GetBrowserWindowCreationStatusForProfile(*profile) != BrowserWindowInterface::CreationStatus::kOk ||
            TakeSpaceMoveFault("transfer")) { reply(true, base::Value(false)); return; }
        auto* source_active = model->GetActiveWebContents();
        auto* destination_active = std::ranges::find(pages, source_active) != pages.end()
            ? source_active : pages[rows->front().GetDict().FindInt("focused").value_or(0)];
        std::map<tab_groups::TabGroupId, tab_groups::TabGroupVisualData> groups;
        std::map<int, std::optional<tab_groups::TabGroupId>> membership;
        std::map<int, bool> pins;
        for (auto* page : pages) {
          const int at = model->GetIndexOfWebContents(page);
          const int tab_id = sessions::SessionTabHelper::IdForTab(page).id();
          const auto group = model->GetTabGroupForTab(at);
          membership.emplace(tab_id, group); pins.emplace(tab_id, TabPinned(model, at));
          if (group) groups.emplace(*group, *GroupVisuals(model, *group));
        }
        // Allocate before detaching: an unavailable window changes nothing.
        auto* created = CreateBlancWindow(BrowserWindowCreateParams(profile, true), waap::NewWindowCreationSource::kMoveTabsToNewWindow);
        if (!created) { reply(true, base::Value(false)); return; }
        if (pages.size() == static_cast<size_t>(model->count()))
          chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, false);
        auto* target = created->GetTabStripModel();
        for (auto* page : pages) {
          const int at = model->GetIndexOfWebContents(page);
          if (auto split = model->GetSplitForTab(at)) model->RemoveSplit(*split);
          RemovePinnedGroup(model, {model->GetIndexOfWebContents(page)});
          SetPinnedTab(model, model->GetIndexOfWebContents(page), false);
          target->InsertWebContentsAt(target->count(),
              model->DetachWebContentsAtForInsertion(model->GetIndexOfWebContents(page)), AddTabTypes::ADD_NONE);
        }
        for (auto* page : pages)
          if (pins.at(sessions::SessionTabHelper::IdForTab(page).id())) SetPinnedTab(target, target->GetIndexOfWebContents(page), true);
        for (const auto& [group, visuals] : groups) {
          std::vector<int> indices;
          for (auto* page : pages)
            if (membership.at(sessions::SessionTabHelper::IdForTab(page).id()) == group)
              indices.push_back(target->GetIndexOfWebContents(page));
          const auto added = NewPinnedGroup(target, indices);
          target->ChangeTabGroupVisuals(added, visuals);
        }
        target->ActivateTabAt(target->GetIndexOfWebContents(destination_active));
        for (const auto& row : *rows) RestoreBatchSplit(created, row.GetDict());
        created->GetWindow()->Show();
        reply(true, base::Value(true)); return;
      }
      if (action == "copy") {
        std::string text;
        for (auto* page : pages) {
          const auto& url = page->GetLastCommittedURL();
          if (!url.SchemeIsHTTPOrHTTPS() && !url.SchemeIsFile()) continue;
          if (!text.empty()) text += "\n";
          text += url.spec();
        }
        if (!text.empty()) WriteClipboardText(base::UTF8ToUTF16(text));
        reply(true, base::Value(!text.empty())); return;
      }
      if (action == "pin" || action == "mute") {
        const bool enable = !std::ranges::all_of(pages, [&](auto* page) {
          return action == "pin" ? TabPinned(model, model->GetIndexOfWebContents(page)) : page->IsAudioMuted();
        });
        if (action == "pin") for (auto* page : pages) {
          const int at = model->GetIndexOfWebContents(page);
          const auto split = model->GetSplitForTab(at);
          if (!split || !model->IsTabSelected(at)) continue;
          for (int selected : model->selection_model().GetListSelectionModel().selected_indices())
            if (model->GetSplitForTab(selected) != split) { reply(true, base::Value(false)); return; }
        }
        if (action == "pin") for (auto* page : pages)
          if (TabPinned(model, model->GetIndexOfWebContents(page)) != enable)
            SetPinnedHome(page, enable ? page->GetVisibleURL().spec() : "");
        auto ordered = pages;
        if (action == "pin" && !enable) std::ranges::reverse(ordered);
        for (auto* page : ordered) {
          if (action == "pin") {
            const int at = model->GetIndexOfWebContents(page);
            if (TabPinned(model, at) == enable) continue;
            if (const auto split = model->GetSplitForTab(at)) {
              const auto range = model->GetSplitData(*split)->GetIndexRange();
              if (model->GetTabGroupForTab(at)) {
                for (int i = range.start(); i < static_cast<int>(range.end()); ++i)
                  SetGroupPinned(model->GetWebContentsAt(i), enable);
              } else {
                for (int i = range.start(); i < static_cast<int>(range.end()); ++i)
                  SetGroupPinned(model->GetWebContentsAt(i), false);
                if (model->IsTabPinned(at) != enable)
                  IslandTabCommand(owner, model, at, TabStripModel::CommandTogglePinned);
              }
            } else SetPinnedTab(model, at, enable);
          } else if (page->IsAudioMuted() != enable) SiteMuteTab::Get(page)->ToggleTab();
        }
        if (action == "pin" && !enable) for (auto* page : pages) {
          const int at = model->GetIndexOfWebContents(page);
          if (model->GetTabGroupForTab(at)) continue;
          const auto split = model->GetSplitForTab(at);
          if (split) {
            const auto range = model->GetSplitData(*split)->GetIndexRange();
            if (at == static_cast<int>(range.start()))
              model->MoveSplitTo(*split, model->count() - range.length(), false, std::nullopt);
          } else model->MoveWebContentsAt(at, model->count() - 1, false);
        }
        reply(true, base::Value(true)); return;
      }
      if (action == "group-name" || action == "group-move" || action == "group-none") {
        if (!model->SupportsTabGroups() || (action != "group-none" && !args[2].is_string()) ||
            !std::ranges::all_of(pages, [&](auto* page) { return CanPlaceBatchTab(model, model->GetIndexOfWebContents(page)); })) {
          reply(true, base::Value(false)); return;
        }
        std::optional<tab_groups::TabGroupId> target;
        std::u16string name;
        if (action == "group-name") {
          name = GroupName(args[2].GetString());
          if (name.empty()) { reply(true, base::Value(false)); return; }
          for (const auto& group : GroupsInOrder(model))
            if (base::i18n::ToLower(GroupVisuals(model, group)->title()) == base::i18n::ToLower(name)) target = group;
        } else if (action == "group-move") {
          target = FindGroup(model, args[2].GetString());
          if (!target) { reply(true, base::Value(false)); return; }
        }
        KeepGroupFolds folds(model);
        std::vector<int> indices;
        for (auto* page : pages) indices.push_back(model->GetIndexOfWebContents(page));
        if (action == "group-none") RemovePinnedGroup(model, indices);
        else if (target) AddToPinnedGroup(model, indices, *target);
        else {
          target = NewPinnedGroup(model, indices);
          model->ChangeTabGroupVisuals(*target, tab_groups::TabGroupVisualData(name, kGroupColor, false));
        }
        reply(true, base::Value(true)); return;
      }
      reply(false, base::Value("Unsupported batch action.")); return;
    }
    if (args.empty() || !args[0].is_int()) {
      reply(false, base::Value("Expected a real tab ID."));
      return;
    }
    int index = -1;
    for (int i = 0; i < model->count(); ++i) {
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() ==
          args[0].GetInt()) {
        index = i;
        break;
      }
    }
    if (index < 0) {
      reply(false, base::Value("Tab no longer exists in this window."));
      return;
    }
    auto* tab = model->GetWebContentsAt(index);
    if (method == "stopDisplayShare" && args.size() == 1) {
      // Ends this tab's getDisplayMedia streams; its camera and microphone
      // stay. Chromium does not allow stopping the managed all-screens kind
      // here (it CHECKs), and Blanc never starts one.
      MediaCaptureDevicesDispatcher::GetInstance()->GetMediaStreamCaptureIndicator()
          ->StopMediaCapturing(tab, MediaStreamCaptureIndicator::kDisplayMedia);
      reply(true, base::Value(true)); return;
    }
    if (method == "captureStop" && args.size() == 1) {
      // Resolve only a current tab in this native window. Stop the real
      // browser-owned stream; the chip remains lit until its indicator clears.
      MediaCaptureDevicesDispatcher::GetInstance()->GetMediaStreamCaptureIndicator()
          ->StopMediaCapturing(tab, MediaStreamCaptureIndicator::kUserMedia);
      reply(true, base::Value(true)); return;
    }
    if (method == "showQuietSettings" && args.size() == 1) {
      ShowQuietSettings(browser); reply(true, base::Value(true)); return;
    }
    if (method == "quietDelay" && (args.size() == 1 || args.size() == 2)) {
      auto* prefs = g_browser_process->local_state();
      if (!prefs || !prefs->FindPreference(kQuietDelay)) { reply(false, base::Value("Quiet setting unavailable.")); return; }
      if (args.size() == 2) {
        if (!args[1].is_string() || !blanc::quiet::ValidDelay(args[1].GetString())) {
          reply(false, base::Value("Invalid Quiet delay.")); return;
        }
        prefs->SetString(kQuietDelay, args[1].GetString());
        prefs->CommitPendingWrite();
      }
      reply(true, base::Value(prefs->GetString(kQuietDelay))); return;
    }
    if ((method == "quietTab" || method == "quietCandidate" || method == "quietEligible") && args.size() == 1) {
      const bool explicit_quiet = method == "quietTab";
      if (!QuietAllowed(browser, tab, explicit_quiet)) { reply(true, base::Value(false)); return; }
      auto document = tab->GetPrimaryMainFrame()->GetWeakDocumentPtr();
      blanc::quiet::DirtyProbe::Run(tab, base::BindOnce(&Handler::QuietProbed,
          weak_factory_.GetWeakPtr(), id, method != "quietEligible", explicit_quiet, browser->GetWeakPtr(), tab->GetWeakPtr(), document));
      return;
    }
    // A quiet tab chosen for Glance loads before the card opens, as shipping's.
    if (method == "wakeTab" && args.size() == 1) {
      tab->GetController().SetNeedsReload();
      tab->GetController().LoadIfNecessary();
      reply(true, base::Value(true)); return;
    }
    if (method == "quietState" && args.size() == 1) {
      const auto active_split = model->active_index() >= 0 ?
          model->GetSplitForTab(model->active_index()) : std::nullopt;
      const auto split = model->GetSplitForTab(index);
      bool family = tab->HasLiveOriginalOpenerChain() || tab->HasOpener();
      GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* candidate) {
        auto* candidates = candidate->GetTabStripModel();
        for (int i = 0; i < candidates->count(); ++i) {
          auto* other = candidates->GetWebContentsAt(i);
          if (other != tab &&
              (other->GetFirstWebContentsInLiveOriginalOpenerChain() == tab ||
               (other->GetOpener() && content::WebContents::FromRenderFrameHost(other->GetOpener()) == tab)))
            family = true;
        }
        return true;
      });
      bool history = false;
      for (int i = 0; i < tab->GetController().GetEntryCount(); ++i)
        history |= tab->GetController().GetEntryAtIndex(i)->GetURL().SchemeIsHTTPOrHTTPS();
      auto* permission = permissions::PermissionRequestManager::FromWebContents(tab);
      std::string native_eligibility = "unknown";
      base::ListValue native_protection_reasons;
      if (performance_manager::PerformanceManager::IsAvailable()) {
        auto page = performance_manager::PerformanceManager::GetPrimaryPageNodeForWebContents(tab);
        auto* policy = performance_manager::policies::DiscardEligibilityPolicy::GetFromGraph(
            performance_manager::PerformanceManager::GetGraph());
        if (page && policy) {
          std::vector<performance_manager::policies::CannotDiscardReason> reasons;
          const auto decision = policy->CanDiscard(page.get(),
              performance_manager::policies::DiscardEligibilityPolicy::DiscardReason::PROACTIVE, true, &reasons);
          for (const auto reason : reasons) {
            native_protection_reasons.Append(
                performance_manager::policies::CannotDiscardReasonToString(reason));
          }
          using Result = performance_manager::policies::CanDiscardResult;
          native_eligibility = decision == Result::kEligible ? "eligible" :
              decision == Result::kProtected ? "protected" : "disallowed";
        }
      }
      bool before_unload = false;
      tab->GetPrimaryMainFrame()->ForEachRenderFrameHost([&](content::RenderFrameHost* frame) {
        before_unload |= frame->GetSuddenTerminationDisablerState(
            blink::mojom::SuddenTerminationDisablerType::kBeforeUnloadHandler);
      });
      auto* media = blanc::quiet::MediaHistory::Get(tab);
      base::ListValue unmapped;
      if (!media->known()) unmapped.Append("silent-media-history");
      const bool sandboxed = HasInheritedSandbox(tab) ||
          tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll);
      const bool inherited_known = media->policy_known() || sandboxed;
      if (!inherited_known) unmapped.Append("inherited-policy");
      if (native_eligibility == "unknown") unmapped.Append("native-eligibility");
      unmapped.Append("storage-preservation");
      // These known observations are read-only. Missing lifecycle proofs must
      // not be mistaken for permission to discard a renderer.
      reply(true, base::Value(base::DictValue()
          .Set("active", index == model->active_index())
          .Set("visiblePane", index == model->active_index() || (split && split == active_split))
          .Set("loading", tab->IsLoading() || tab->GetController().GetPendingEntry())
          .Set("pinned", TabPinned(model, index)).Set("muted", tab->IsAudioMuted())
          .Set("audible", tab->IsCurrentlyAudible()).Set("capturing", TabIsCapturing(tab))
          .Set("permissionPending", permission ? base::Value(permission->IsRequestInProgress()) : base::Value())
          .Set("liveOpenerFamily", family).Set("restorableHttpHistory", history)
          .Set("usedMedia", media->known() ? base::Value(media->used()) : base::Value())
          .Set("inheritedPolicy", inherited_known ? base::Value(media->inherited_policy() || sandboxed) : base::Value())
          .Set("nativeEligibility", native_eligibility)
          .Set("nativeProtectionReasons", std::move(native_protection_reasons))
          .Set("beforeUnload", before_unload)
          .Set("safeToDiscard", false)
          .Set("unmapped", std::move(unmapped))));
      return;
    }
    if (method == "quietProbe" && args.size() == 1) {
      blanc::quiet::DirtyProbe::Run(tab, base::BindOnce(
          [](base::WeakPtr<Handler> handler, std::string request_id,
             blanc::quiet::DirtyResult result) {
            if (handler) handler->Reply(request_id, true, base::Value(base::DictValue()
                .Set("complete", result.complete).Set("dirty", result.dirty)
                .Set("deepScrolled", result.deep_scrolled)
                .Set("hasSessionStorage", result.has_session_storage)));
          }, weak_factory_.GetWeakPtr(), id));
      return;
    }
    if (method == "copyTabLink" && args.size() == 3 &&
        args[1].is_string() && args[2].is_string()) {
      const GURL url = tab->GetLastCommittedURL();
      const std::string& expected = args[1].GetString();
      const std::string& text = args[2].GetString();
      const GURL copied(text);
      GURL::Replacements no_query;
      no_query.ClearQuery();
      if ((!url.SchemeIsHTTPOrHTTPS() && !url.SchemeIsFile()) ||
          url.spec() != expected || tab->GetVisibleURL() != url ||
          tab->GetController().GetPendingEntry() || !copied.is_valid() ||
          text.size() > expected.size() ||
          copied.ReplaceComponents(no_query) != url.ReplaceComponents(no_query)) {
        reply(false, base::Value("The page changed; reopen the link menu."));
        return;
      }
      WriteClipboardText(base::UTF8ToUTF16(text));
      reply(true, base::Value(true));
      return;
    }
    if (method == "duplicateTab" && args.size() == 1) {
      // Do not clone away an inherited/CSP sandbox or an unsettled document.
      if (tab->GetController().GetPendingEntry() ||
          tab->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll) ||
          !chrome::CanDuplicateTabAt(browser, index)) {
        reply(true, base::Value(false)); return;
      }
      // Native Chromium owns navigation/policy cloning. Like shipping Blanc,
      // the new tab starts with the page title, not the source's custom name.
      auto* duplicate = chrome::DuplicateTabAt(browser, index);
      if (duplicate) duplicate->RemoveUserData(kTabNameKey);
      reply(true, base::Value(duplicate != nullptr)); return;
    }
    if (method == "renameTab" && args.size() == 2 && args[1].is_string()) {
      reply(true, base::Value(RenameTab(browser, tab, args[1].GetString())));
      return;
    }
    if (method == "startPinMenuState" && args.size() == 1) {
      reply(true, base::Value(StartPinMenuState(TabProfile(tab), tab))); return;
    }
    if (method == "toggleStartPin" && args.size() == 2 && args[1].is_string()) {
      reply(true, base::Value(ToggleStartPinFromTab(TabProfile(tab), tab, args[1].GetString()))); return;
    }
    if (method == "find" || method == "stopFind") {
      if (index != model->active_index() && tab != owner->CommandTarget()) {
        reply(false, base::Value("Find requires the active tab in this window.")); return;
      }
      if (method == "stopFind" && args.size() == 1) {
        owner->StopFind(); reply(true, base::Value()); return;
      }
      if (method == "find" && args.size() == 4 && args[1].is_string() &&
          args[2].is_bool() && args[3].is_bool() &&
          !args[1].GetString().empty() && args[1].GetString().size() <= 4096) {
        owner->FindText(args[1].GetString(), args[2].GetBool(), args[3].GetBool());
        reply(true, base::Value()); return;
      }
      reply(false, base::Value("Invalid find request.")); return;
    }
    if (method == "newTabBelow" && args.size() == 1) {
      const auto group = model->GetTabGroupForTab(index);
      chrome::AddTabAt(browser, GURL("chrome://newtab/"), index + 1, true);
      if (group) AddToPinnedGroup(model, {model->active_index()}, *group);
      reply(true, base::Value(true));
      return;
    }
    if ((method == "closeAbove" || method == "closeBelow") && args.size() == 1) {
      // Preserve the named tab and pinned tabs, matching Electron's menu policy.
      for (int i = model->count() - 1; i >= 0; --i) {
        if (!TabPinned(model, i) && (method == "closeAbove" ? i < index : i > index))
          model->CloseWebContentsAt(i, TabCloseTypes::CLOSE_CREATE_HISTORICAL_TAB);
      }
      reply(true, base::Value(true));
      return;
    }
    if (method == "toggleBookmark" || method == "saveFavorite") {
      // The Island's heart and /save act on the tab it names; main re-reads
      // the committed page here rather than trusting a renderer-supplied URL.
      // A private tab is never a Favorite, as in shipping, in any window.
      auto* tab_profile = TabProfile(tab);
      if (!CanEditFavorites(tab_profile)) {
        reply(false, base::Value(tab_profile->IsOffTheRecord()
            ? "Favorites are unavailable in private tabs."
            : "Favorites editing is disabled."));
        return;
      }
      if (tab->GetController().GetPendingEntry() ||
          tab->GetVisibleURL() != tab->GetLastCommittedURL()) {
        reply(false, base::Value("Wait for the page to finish loading."));
        return;
      }
      auto* favorites = LoadedBookmarkModel(tab_profile);
      const GURL& url = tab->GetPrimaryMainFrame()->GetLastCommittedURL();
      if (!favorites || !IsFavoritable(url)) {
        reply(false, base::Value(tab_profile->IsOffTheRecord()
            ? "Favorites are unavailable in private tabs."
            : "Only web pages can be Favorites."));
        return;
      }
      const std::u16string title = tab->GetTitle();
      if (method == "toggleBookmark" && args.size() == 1) {
        const auto result = ToggleFavorite(favorites, url, title);
        if (!result) reply(false, base::Value(
            "Unable to change this Favorite safely. It may have multiple or managed bookmarks; open Favorites to manage them."));
        else reply(true, base::Value(*result));
        return;
      }
      if (method == "saveFavorite" && args.size() == 2 && args[1].is_string()) {
        const auto result = SaveFavorite(favorites, url, title, args[1].GetString());
        if (!result) reply(false, base::Value(
            "Unable to change this Favorite safely. It may have multiple or managed bookmarks; open Favorites to manage them."));
        else reply(true, base::Value(*result));
        return;
      }
      reply(false, base::Value("Expected a tab ID and a folder name."));
      return;
    }
    if ((method == "setPinnedHome" || method == "returnPinnedHome") && args.size() == 1) {
      if (!TabPinned(model, index)) { reply(true, base::Value(false)); return; }
      if (method == "setPinnedHome") {
        const GURL url = tab->GetVisibleURL();
        if (tab->GetController().GetPendingEntry() || !ValidPinnedHome(url) || PinnedHome(tab) == url.spec()) {
          reply(true, base::Value(false)); return;
        }
        SetPinnedHome(tab, url.spec());
      } else {
        const GURL home(PinnedHome(tab));
        // A remembered path is not a fresh file-access grant.
        if (!ValidPinnedHome(home) || home.SchemeIsFile() || home == tab->GetVisibleURL()) {
          reply(true, base::Value(false)); return;
        }
        content::NavigationController::LoadURLParams params(home);
        params.transition_type = ui::PAGE_TRANSITION_TYPED;
        tab->GetController().LoadURLWithParams(params);
      }
      reply(true, base::Value(true)); return;
    }
    if (method == "togglePinned" && args.size() == 1) {
      const bool pinning = !TabPinned(model, index);
      std::vector<content::WebContents*> pin_members{tab};
      if (const auto pair = model->GetSplitForTab(index)) {
        pin_members.clear(); const auto range = model->GetSplitData(*pair)->GetIndexRange();
        for (int i = range.start(); i < static_cast<int>(range.end()); ++i) pin_members.push_back(model->GetWebContentsAt(i));
      }
      // TabStripModel moves the tab to the pinned boundary itself, so re-read
      // its state at the new index.
      const auto split = model->GetSplitForTab(index);
      if (split) {
        // The public context command preserves a native split. Refuse an
        // unrelated multi-selection rather than mutating untargeted tabs.
        if (model->IsTabSelected(index)) {
          for (int selected : model->selection_model().GetListSelectionModel().selected_indices()) {
            if (model->GetSplitForTab(selected) != split) {
              reply(false, base::Value("Select only this Split View before pinning it."));
              return;
            }
          }
        }
        if (model->GetTabGroupForTab(index)) {
          const bool pinned = !TabPinned(model, index);
          const auto range = model->GetSplitData(*split)->GetIndexRange();
          for (int i = range.start(); i < static_cast<int>(range.end()); ++i)
            SetGroupPinned(model->GetWebContentsAt(i), pinned);
        } else {
          const auto range = model->GetSplitData(*split)->GetIndexRange();
          const bool logical_pin = GroupPinned(tab);
          for (int i = range.start(); i < static_cast<int>(range.end()); ++i)
            SetGroupPinned(model->GetWebContentsAt(i), false);
          if (!logical_pin) IslandTabCommand(owner, model, index, TabStripModel::CommandTogglePinned);
        }
      } else {
        SetPinnedTab(model, index, !TabPinned(model, index));
      }
      for (auto* member : pin_members)
        SetPinnedHome(member, pinning ? member->GetVisibleURL().spec() : "");
      const int moved_index = model->GetIndexOfWebContents(tab);
      if (!split && !TabPinned(model, moved_index) && !model->GetTabGroupForTab(moved_index))
        model->MoveWebContentsAt(moved_index, model->count() - 1, false);
      reply(true, base::Value(TabPinned(model, model->GetIndexOfWebContents(tab))));
      return;
    }
    // Site controls' Stop allowing (shipping's forgetActiveCertificateException):
    // Chromium forgets this host's continue decisions in the tab's own
    // profile and closes its connections, so the next load checks again;
    // the tab reloads unless the second argument is false.
    if (method == "forgetCertificateException" && (args.size() == 1 || (args.size() == 2 && args[1].is_bool()))) {
      const GURL url = tab->GetLastCommittedURL();
      auto* delegate = StatefulSSLHostStateDelegateFactory::GetForProfile(TabProfile(tab));
      if (!delegate || !url.SchemeIs(url::kHttpsScheme)) { reply(true, base::Value(false)); return; }
      delegate->RevokeUserAllowExceptionsHard(std::string(url.host()));
      if (args.size() == 1 || args[1].GetBool()) tab->GetController().Reload(content::ReloadType::NORMAL, true);
      reply(true, base::Value(true));
      return;
    }
    if (method == "toggleSiteMute" && args.size() == 1) {
      const auto host = AudioHost(tab);
      if (host.empty()) { reply(true, base::Value(false)); return; }
      auto* tab_profile = Profile::FromBrowserContext(tab->GetBrowserContext());
      const bool muted = !SiteSoundBlocked(tab_profile, tab->GetLastCommittedURL());
      SetSiteSoundBlocked(tab_profile, tab->GetLastCommittedURL(), muted);
      GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* other) {
        if (other->GetProfile() != profile) return true;
        auto* other_model = other->GetTabStripModel();
        for (int i = 0; i < other_model->count(); ++i) {
          auto* other_tab = other_model->GetWebContentsAt(i);
          if (AudioHost(other_tab) == host) SiteMuteTab::Get(other_tab)->Apply(true);
        }
        return true;
      });
      reply(true, base::Value(muted)); return;
    }
    if (method == "toggleMuted" && args.size() == 1) {
      // Per-tab mute on the WebContents, as Electron's toggleTabMuted does.
      SiteMuteTab::Get(tab)->ToggleTab();
      reply(true, base::Value(tab->IsAudioMuted()));
      return;
    }
    if ((method == "groupTabByName" && args.size() == 2 && args[1].is_string()) ||
        (method == "setTabGroup" && args.size() == 2 &&
         (args[1].is_string() || args[1].is_none()))) {
      if (!model->SupportsTabGroups()) {
        reply(true, base::Value(false));
        return;
      }
      // Group the complete native split, preserving its membership and focus.
      std::vector<int> members{index};
      if (const auto split = model->GetSplitForTab(index)) {
        members.clear();
        const auto range = model->GetSplitData(*split)->GetIndexRange();
        for (int i = range.start(); i < static_cast<int>(range.end()); ++i) members.push_back(i);
      }
      std::optional<tab_groups::TabGroupId> target;
      if (method == "groupTabByName") {
        // Electron's groupTabByName: find-or-create by lowercase name.
        const std::u16string name = GroupName(args[1].GetString());
        if (name.empty()) {
          reply(true, base::Value(false));
          return;
        }
        for (const auto& group : GroupsInOrder(model)) {
          const auto* visuals = GroupVisuals(model, group);
          if (visuals && base::i18n::ToLower(visuals->title()) == base::i18n::ToLower(name)) target = group;
        }
        if (!target) {
          // Preserve Blanc pin metadata while joining the native group.
          target = NewPinnedGroup(model, members);
          model->ChangeTabGroupVisuals(*target,
              tab_groups::TabGroupVisualData(name, kGroupColor, /*is_collapsed=*/false));
          reply(true, base::Value(true));
          return;
        }
      } else if (args[1].is_string()) {
        // A requested group that no longer exists is a no-op; it must not
        // ungroup the tab instead (Electron's setTabGroup rule).
        target = FindGroup(model, args[1].GetString());
        if (!target) {
          reply(true, base::Value(false));
          return;
        }
      }
      // A person grouping the Glance tab means it: it stays there afterwards.
      if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(index)).id() == owner->glance_reference)
        owner->glance_origin_group = target;
      if (model->GetTabGroupForTab(index) != target) {
        if (target) AddToPinnedGroup(model, members, *target);
        else RemovePinnedGroup(model, members);
      }
      reply(true, base::Value(true));
      return;
    }
    if (method == "moveTabToNewWindow" && args.size() == 1) {
      if (model->count() == 1 || !chrome::CanMoveTabsToNewWindow(browser, {index})) {
        reply(true, base::Value(false)); return;
      }
      // A Glance pair is a real native split; Chromium moves a whole split
      // together, so take it apart first when either side is leaving --
      // EndGlance restores the tab staying behind to its pre-Glance spot
      // and activates it, the same as any other way Glance ends.
      const int moving_id = sessions::SessionTabHelper::IdForTab(tab).id();
      if (owner->glance_main >= 0 && (moving_id == owner->glance_main || moving_id == owner->glance_reference)) {
        const int other_id = moving_id == owner->glance_main ? owner->glance_reference : owner->glance_main;
        content::WebContents* stays = nullptr;
        for (int i = 0; i < model->count(); ++i)
          if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() == other_id)
            stays = model->GetWebContentsAt(i);
        EndGlance(owner, stays);
      }
      const int moving_index = model->GetIndexOfWebContents(tab);
      if (moving_index == TabStripModel::kNoTab) {
        reply(false, base::Value("The tab could not be moved to a new window.")); return;
      }
      const auto moved = tab->GetWeakPtr();
      chrome::MoveTabsToNewWindow(browser, {moving_index});
      auto* destination = moved ? GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(moved.get()) : nullptr;
      if (!destination || destination == browser) {
        reply(false, base::Value("The tab could not be moved to a new window.")); return;
      }
      // Match windowRuntimes' SessionID-ordered runtime labels.
      std::vector<int> windows;
      for (auto* live : Owner::Live())
        if (live->view) windows.push_back(live->browser->GetSessionID().id());
      std::sort(windows.begin(), windows.end());
      const auto found = std::find(windows.begin(), windows.end(), destination->GetSessionID().id());
      if (found == windows.end()) {
        reply(false, base::Value("The new window Island is unavailable.")); return;
      }
      const auto ordinal = std::distance(windows.begin(), found);
      reply(true, base::Value(ordinal == 0 ? "primary" : "window-" + base::NumberToString(ordinal + 1)));
      return;
    }
    if (method == "moveTab" && args.size() == 3 &&
        (args[1].is_string() || args[1].is_none()) &&
        (args[2].is_int() || args[2].is_none())) {
      // Electron's resolveTabMove: the pinned state never changes, a tab
      // lands only inside the target bucket (pinned, a named group, or the
      // loose run). A loose insertion may name the first tab of a group
      // as its boundary, never an interior group tab. Unknown groups and
      // another window's tabs are rejected rather than coerced.
      // Chromium has no grouped pins, so a pinned tab moves only among pins.
      const bool pinned = TabPinned(model, index);
      std::optional<tab_groups::TabGroupId> target;
      if (args[1].is_string()) {
        target = model->SupportsTabGroups() ? FindGroup(model, args[1].GetString())
                                            : std::nullopt;
        if (!target || pinned) {
          reply(true, base::Value(false));
          return;
        }
      }
      content::WebContents* before = nullptr;
      if (args[2].is_int()) {
        for (int i = 0; i < model->count(); ++i) {
          if (sessions::SessionTabHelper::IdForTab(model->GetWebContentsAt(i)).id() ==
              args[2].GetInt()) {
            before = model->GetWebContentsAt(i);
            break;
          }
        }
        const int b = before ? model->GetIndexOfWebContents(before) : -1;
        const auto before_group = b >= 0 && model->SupportsTabGroups()
                                      ? model->GetTabGroupForTab(b) : std::nullopt;
        const bool loose_group_boundary = !pinned && !target && before_group &&
            model->group_model()->GetTabGroup(*before_group)->ListTabs().start() ==
                static_cast<size_t>(b);
        // A group's first tab dropped just above its own group (before
        // itself, loose): Chromium leaves a tab removed from the front of a
        // group in place, directly above it.
        if (before == tab && !pinned && !target && before_group &&
            model->group_model()->GetTabGroup(*before_group)->ListTabs().start() ==
                static_cast<size_t>(b)) {
          RemovePinnedGroup(model, {b});
          reply(true, base::Value(!model->GetTabGroupForTab(model->GetIndexOfWebContents(tab))));
          return;
        }
        if (!before || before == tab || TabPinned(model, b) != pinned ||
            (before_group != target && !loose_group_boundary)) {
          reply(true, base::Value(before == tab));
          return;
        }
      }
      const auto moving_split = model->GetSplitForTab(index);
      if (moving_split && tab->GetUserData(kPersistentSplitKey)) {
        const auto range = model->GetSplitData(*moving_split)->GetIndexRange();
        const int first = static_cast<int>(range.start());
        const int count = static_cast<int>(range.length());
        for (int i = first; i < first + count; ++i)
          if (!model->GetWebContentsAt(i)->GetUserData(kPersistentSplitKey)) {
            reply(true, base::Value(false)); return;
          }
        int boundary = model->count();
        if (before) {
          boundary = model->GetIndexOfWebContents(before);
          if (auto destination = model->GetSplitForTab(boundary)) {
            if (destination == moving_split) {
              reply(true, base::Value(model->GetTabGroupForTab(index) == target)); return;
            }
            boundary = static_cast<int>(model->GetSplitData(*destination)->GetIndexRange().start());
          }
        } else if (pinned) boundary = model->IndexOfFirstNonPinnedTab();
        else if (target) boundary = static_cast<int>(model->group_model()->GetTabGroup(*target)->ListTabs().end());
        const int to = boundary > first ? boundary - count : boundary;
        model->MoveSplitTo(*moving_split, to, pinned, target);
        const int now = model->GetIndexOfWebContents(tab);
        reply(true, base::Value(model->GetSplitForTab(now) == moving_split &&
            model->GetTabGroupForTab(now) == target && TabPinned(model, now) == pinned));
        return;
      }
      // A single-tab drop beside a split must target its leading boundary.
      if (before) {
        const int b = model->GetIndexOfWebContents(before);
        if (auto destination = model->GetSplitForTab(b))
          before = model->GetWebContentsAt(model->GetSplitData(*destination)->GetIndexRange().start());
      }
      const auto group_of = [&](int i) {
        return model->SupportsTabGroups() ? model->GetTabGroupForTab(i) : std::nullopt;
      };
      KeepGroupFolds folds(model);
      // Membership first (Chromium keeps groups contiguous and moves the tab
      // to the group's edge), then the position within the bucket.
      if (!pinned && group_of(index) != target) {
        if (target) AddToPinnedGroup(model, {index}, *target);
        else RemovePinnedGroup(model, {index});
      }
      index = model->GetIndexOfWebContents(tab);
      int to;
      if (before) {
        const int b = model->GetIndexOfWebContents(before);
        to = b > index ? b - 1 : b;
      } else if (pinned) {
        to = model->IndexOfFirstNonPinnedTab() - 1;
      } else if (target) {
        to = static_cast<int>(model->group_model()->GetTabGroup(*target)->ListTabs().end()) - 1;
      } else {
        // A null before-id means the end of the entire strip. Loose runs may
        // follow groups; searching backward for an existing loose tab would
        // leave a sole loose tab stranded before the trailing group.
        to = model->count() - 1;
      }
      if (to != index) model->MoveWebContentsAt(index, to, false);
      // Chromium may adjust membership when a tab crosses a group edge;
      // re-assert the requested bucket and report what actually happened.
      index = model->GetIndexOfWebContents(tab);
      if (!pinned && group_of(index) != target) {
        if (target) AddToPinnedGroup(model, {index}, *target);
        else RemovePinnedGroup(model, {index});
        index = model->GetIndexOfWebContents(tab);
      }
      reply(true, base::Value(TabPinned(model, index) == pinned &&
                              (pinned || group_of(index) == target)));
      return;
    }
    if (method == "switchTab") {
      // Choosing the Glance tab another way opens it as the tab (F34).
      if (owner->glance_main >= 0 &&
          sessions::SessionTabHelper::IdForTab(tab).id() == owner->glance_reference) {
        EndGlance(owner, tab);
      } else {
        model->ActivateTabAt(index);
      }
    } else if (method == "closeSplit") {
      const auto split = model->GetSplitForTab(index);
      if (!split || !tab->GetUserData(kPersistentSplitKey)) {
        reply(true, base::Value(false)); return;
      }
      const auto range = model->GetSplitData(*split)->GetIndexRange();
      for (int i = range.start(); i < static_cast<int>(range.end()); ++i)
        if (!model->GetWebContentsAt(i)->GetUserData(kPersistentSplitKey)) {
          reply(true, base::Value(false)); return;
        }
      // Native batch closing records one historical Split entry and retains
      // Chromium's unload/cancellation handling, including private exclusion.
      if (static_cast<size_t>(model->count()) == range.length())
        chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, false);
      int focused = index;
      for (int i = range.start(); i < static_cast<int>(range.end()); ++i) {
        const auto* state = static_cast<PersistentSplitData*>(model->GetWebContentsAt(i)->GetUserData(kPersistentSplitKey));
        if (state && state->focused) focused = i;
      }
      ui::ListSelectionModel selection;
      selection.SetSelectedIndex(focused);
      for (size_t i = range.start(); i < range.end(); ++i) selection.AddIndexToSelection(i);
      auto& pending_close = split_closes_[id];
      pending_close.browser = browser->GetWeakPtr();
      for (size_t i = range.start(); i < range.end(); ++i) {
        auto* closing_tab = model->GetWebContentsAt(i);
        pending_close.tabs.push_back(sessions::SessionTabHelper::IdForTab(closing_tab).id());
        pending_close.watches.push_back(std::make_unique<SplitCloseWatch>(closing_tab,
            TabPinned(model, i),
            base::BindRepeating(&Handler::SplitCloseCancelled, weak_factory_.GetWeakPtr(), id)));
      }
      model->SetSelectionFromModel(selection);
      model->CloseSelectedTabs();
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
          base::BindOnce(&Handler::CheckSplitClose, weak_factory_.GetWeakPtr(), id));
      return;
    } else if (method == "closeTab") {
      if (IsMiniWindow(browser) && model->count() == 1) {
        reply(true, base::Value(true));
        base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
            base::BindOnce([](base::WeakPtr<BrowserWindowInterface> browser) {
              if (browser && IsMiniWindow(browser.get())) browser->GetWindow()->Close();
            }, browser->GetWeakPtr()));
        return;
      }
      int replacement = -1;
      if (model->count() == 1) {
        chrome::AddTabAt(browser, GURL("chrome://newtab/"), -1, true);
        replacement = sessions::SessionTabHelper::IdForTab(model->GetActiveWebContents()).id();
      }
      auto& pending_close = split_closes_[id];
      pending_close.replacement_blank_id = replacement;
      pending_close.browser = browser->GetWeakPtr();
      pending_close.single_tab = true;
      pending_close.tabs.push_back(sessions::SessionTabHelper::IdForTab(tab).id());
      pending_close.watches.push_back(std::make_unique<SplitCloseWatch>(tab,
          TabPinned(model, index),
          base::BindRepeating(&Handler::SplitCloseCancelled, weak_factory_.GetWeakPtr(), id)));
      if (!ParkClosedTab(browser, tab))
        model->CloseWebContentsAt(index, TabCloseTypes::CLOSE_CREATE_HISTORICAL_TAB);
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE,
          base::BindOnce(&Handler::CheckSplitClose, weak_factory_.GetWeakPtr(), id));
      return;
    } else if ((method == "searchTab" || method == "createSearchTab" || method == "externalTab" || method == "navigateTab") && args.size() == 5 && args[1].is_string() &&
               args[2].is_string() && args[3].is_string() && args[4].is_string()) {
      auto* frame = tab->GetPrimaryMainFrame();
      const GURL committed = frame ? frame->GetLastCommittedURL() : GURL();
      auto* tab_profile = TabProfile(tab);
      const bool visible = BlancSearchVisibleMatches(tab->GetVisibleURL(), committed,
          !tab_profile->IsOffTheRecord(), tab_profile->IsIncognitoProfile() && tab_profile->IsPrimaryOTRProfile());
      if (!frame || args[4].GetString() != base::NumberToString(owner->search_selection_epoch) || !BlancSearchIntentCurrent(index == model->active_index(),
              tab->GetController().GetPendingEntry() != nullptr, visible,
              base::NumberToString(frame->GetNavigationId()), args[2].GetString(),
              committed.spec(), args[3].GetString())) {
        reply(false, base::Value("The page changed before the search could start.")); return;
      }
      if (method == "navigateTab") {
        const GURL direct(args[1].GetString());
        if (!direct.is_valid() || !direct.SchemeIsHTTPOrHTTPS()) {
          reply(false, base::Value("This address cannot be opened.")); return;
        }
        StartObservedNavigation(id, tab, direct, ui::PAGE_TRANSITION_TYPED); return;
      }
      if (method == "externalTab") {
        const std::string& raw = args[1].GetString();
        const GURL external(raw);
        if (raw.empty() || raw.size() > 8192 ||
            std::ranges::any_of(raw, [](unsigned char c) {
              return c <= 0x20 || c == 0x7f || c == '\\' || c == '\"' || c == '`';
            }) || !external.is_valid() || !(external.SchemeIs("mailto") ||
              external.SchemeIs("tel") || external.SchemeIs("facetime") || external.SchemeIs("sms"))) {
          reply(false, base::Value("This address cannot be opened.")); return;
        }
        const auto weak_self = weak_factory_.GetWeakPtr();
        tab->GetController().LoadURL(external, content::Referrer(), ui::PAGE_TRANSITION_TYPED, std::string());
        if (!weak_self) return;
        base::DictValue outcome; outcome.Set("status", "handoff-requested");
        reply(true, base::Value(std::move(outcome))); return;
      }
      std::u16string query16;
      if (!base::UTF8ToUTF16(args[1].GetString().data(), args[1].GetString().size(), &query16) ||
          base::TrimWhitespace(query16, base::TRIM_ALL).empty()) {
        reply(false, base::Value("Enter a search or address.")); return;
      }
      const auto weak_tab = tab->GetWeakPtr();
      const auto weak_self = weak_factory_.GetWeakPtr();
      const auto weak_browser = browser->GetWeakPtr();
      const auto weak_owner = owner->GetWeakPtr();
      const auto resolution = blanc::custom_search::ResolveCurrentSelectedShipping(profile, args[1].GetString());
      if (!weak_self || !weak_tab || !weak_browser || !weak_owner) return;
      auto* current_model = weak_browser->GetTabStripModel();
      frame = weak_tab->GetPrimaryMainFrame();
      if (!frame || !current_model || args[4].GetString() != base::NumberToString(weak_owner->search_selection_epoch) || current_model->GetActiveWebContents() != weak_tab.get() ||
          weak_tab->GetController().GetPendingEntry() ||
          base::NumberToString(frame->GetNavigationId()) != args[2].GetString() ||
          frame->GetLastCommittedURL().spec() != args[3].GetString()) {
        reply(false, base::Value("The page changed before the search could start.")); return;
      }
      if (resolution.status != blanc::custom_search::ShippingStatus::kReady || !resolution.url) {
        reply(false, base::Value("The selected search provider is loading or unavailable.")); return;
      }
      if (method == "createSearchTab") {
        const uint64_t start_epoch = weak_owner->search_selection_epoch;
        CreatedSearchTabCapture capture(current_model, weak_tab.get());
        auto* returned = chrome::AddAndReturnTabAt(weak_browser.get(), GURL("about:blank"), -1, true);
        if (!weak_self || !weak_browser || !weak_tab || !weak_owner) return;
        auto new_tab = capture.Match(returned);
        if (!new_tab || weak_owner->search_selection_epoch != start_epoch + 1) {
          reply(false, base::Value("The new search tab could not be opened.")); return;
        }
        StartObservedNavigation(id, new_tab.get(), GURL(*resolution.url), ui::PAGE_TRANSITION_GENERATED, true, weak_owner->search_selection_epoch);
        return;
      }
      StartObservedNavigation(id, weak_tab.get(), GURL(*resolution.url), ui::PAGE_TRANSITION_GENERATED);
      return;
    } else if (method == "navigate" && args.size() == 2 && args[1].is_string()) {
      const GURL url(args[1].GetString());
      // Mahjong deals and Blanc Canvas open their bundled fork pages directly.
      const bool internal_studio = url.SchemeIs("chrome") && url.host() == "blanc-prototype" &&
          (url.path() == "/pages/mahjong.html" || url.path() == "/pages/paint.html");
      if (!url.SchemeIsHTTPOrHTTPS() && !internal_studio) {
        reply(false, base::Value("Navigation requires an HTTP or HTTPS URL."));
        return;
      }
      tab->GetController().LoadURL(url, content::Referrer(),
                                   ui::PAGE_TRANSITION_TYPED, std::string());
    } else if (method == "goBack" && tab->GetController().CanGoBack()) {
      tab->GetController().GoBack();
    } else if (method == "goForward" && tab->GetController().CanGoForward()) {
      tab->GetController().GoForward();
    } else if (method == "reload") {
      tab->GetController().Reload(content::ReloadType::NORMAL, false);
    } else if (method == "stop") {
      tab->Stop();
    } else {
      reply(false, base::Value("Unavailable in this prototype: " + method));
      return;
    }
    reply(true, base::Value());
  }
  void StoreResults(const std::string& callback, std::optional<std::string> body) {
    store_loader_.reset();
    if (!body) {
      Reply(callback, false, base::Value("Store search unavailable. Try again or open the Store."));
      return;
    }
    auto items = ParseStoreResults(*body);
    base::DictValue result;
    result.Set("items", std::move(items));
    Reply(callback, true, base::Value(std::move(result)));
  }
  void StoreIcon(const std::string& id, std::optional<std::string> body) {
    icon_loaders_.erase(id);
    std::string type;
    if (body && body->size() >= 12) {
      if (body->compare(0, 8, "\x89PNG\r\n\x1a\n", 8) == 0) type = "png";
      else if (body->compare(0, 3, "\xff\xd8\xff", 3) == 0) type = "jpeg";
      else if (body->substr(0, 4) == "RIFF" && body->substr(8, 4) == "WEBP") type = "webp";
    }
    if (type.empty()) { Reply(id, false, base::Value("Icon unavailable.")); return; }
    Reply(id, true, base::Value("data:image/" + type + ";base64," + base::Base64Encode(*body)));
  }
  std::map<std::string, std::unique_ptr<network::SimpleURLLoader>> icon_loaders_;
  std::unique_ptr<network::SimpleURLLoader> store_loader_;
  std::string store_callback_;
  uint64_t space_save_generation_ = 0;
  bool space_save_pending_ = false;
  std::unique_ptr<IslandExtensionMenu> extension_menu_;
  std::unique_ptr<views::MenuModelAdapter> extension_menu_adapter_;
  std::unique_ptr<views::MenuRunner> extension_menu_runner_;
  base::CancelableTaskTracker tracker_;
  std::unique_ptr<TabImporter> tab_importer_;
  // Rail hover previews: one-off thumbnail requests waiting for Chromium's
  // first picture, by reply id. Each ends with its reply.
  std::map<std::string, std::unique_ptr<ThumbnailImage::Subscription>> thumbnail_requests_;
  // Pictures ahead of time: background tabs being drawn for their first
  // picture, by tab id, a few at once. Each ends with its picture or 5s.
  static constexpr size_t kMaxThumbnailWarms = 2;
  std::map<int, std::unique_ptr<ThumbnailImage::Subscription>> thumbnail_warms_;
  void EndThumbnailWarm(int tab_id) { thumbnail_warms_.erase(tab_id); }
  void FinishThumbnailRequest(const std::string& id, ThumbnailImage::CompressedThumbnailData data) {
    // Not from inside the subscription's own callback: Chromium forbids
    // destroying a subscription there, so the reply is posted.
    if (thumbnail_requests_.erase(id)) Reply(id, true, ThumbnailReply(data));
  }
  base::WeakPtrFactory<Handler> weak_factory_{this};
};
struct WindowIdentityState {
  base::WeakPtr<BrowserWindowInterface> browser;
  std::string id;
  std::string space;
  std::map<std::string, std::string> groups;
};
auto& WindowIdentities() {
  static base::NoDestructor<std::map<BrowserWindowInterface*, WindowIdentityState>> states;
  std::erase_if(*states, [](const auto& item) { return !item.second.browser; });
  return *states;
}
}  // namespace

namespace {
class TabNameData : public base::SupportsUserData::Data {
 public:
  explicit TabNameData(std::string value) : name(std::move(value)) {}
  std::string name;
};
class TabIdentityData : public base::SupportsUserData::Data {
 public:
  explicit TabIdentityData(std::string value) : id(std::move(value)) {}
  std::string id;
};
void SaveInheritedSandbox(content::WebContents* tab) {
  const std::string state = InheritedSandboxState(tab);
  const bool policy = HasInheritedDocumentPolicy(tab);
  if ((state.empty() && !policy) || tab->GetBrowserContext()->IsOffTheRecord()) return;
  GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
    if (browser->GetTabStripModel()->GetIndexOfWebContents(tab) == TabStripModel::kNoTab) return true;
    if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile())) {
      if (!state.empty()) service->AddTabExtraData(browser->GetSessionID(),
          sessions::SessionTabHelper::IdForTab(tab), kInheritedSandboxKey, state);
      if (policy) service->AddTabExtraData(browser->GetSessionID(),
          sessions::SessionTabHelper::IdForTab(tab), kInheritedDocumentPolicyKey, "1");
    }
    return false;
  });
}
// Sticky: a later main-frame navigation can add flags (Chromium's inherited
// flags for it, never a page's own CSP sandbox) but never removes one.
class InheritedSandboxData : public base::SupportsUserData::Data,
                             public content::WebContentsObserver {
 public:
  InheritedSandboxData(content::WebContents* tab, uint32_t value)
      : content::WebContentsObserver(tab), flags(value & kKnownSandboxFlags) {}
  void DidStartNavigation(content::NavigationHandle* navigation) override {
    if (!navigation->IsInPrimaryMainFrame()) return;
    const uint32_t inherited =
        static_cast<uint32_t>(navigation->SandboxFlagsInherited()) & kKnownSandboxFlags;
    if ((flags | inherited) == flags) return;
    flags |= inherited;
    SaveInheritedSandbox(web_contents());
  }
  uint32_t flags;
};
}
void NoteInheritedSandbox(content::WebContents* tab) {
  if (!IsEnabled() || !tab) return;
  if (!tab->GetUserData(kInheritedSandboxKey)) {
    // Seen before its first document commits, a tab's flags are exactly what
    // it was born with: an opener's propagating sandbox, or restore's flags.
    auto& controller = tab->GetController();
    const bool unborn = controller.IsInitialNavigation() || controller.IsInitialBlankNavigation();
    tab->SetUserData(kInheritedSandboxKey, std::make_unique<InheritedSandboxData>(
        tab, unborn ? ActiveSandboxFlags(tab->GetPrimaryMainFrame()) : 0));
  }
  // Also on a move: the mark belongs to the window that now holds the tab.
  SaveInheritedSandbox(tab);
}
uint32_t InheritedSandboxFlags(content::WebContents* tab) {
  auto* data = tab ? static_cast<InheritedSandboxData*>(tab->GetUserData(kInheritedSandboxKey)) : nullptr;
  return data ? data->flags : 0;
}
bool HasInheritedDocumentPolicy(content::WebContents* tab) {
  return tab && (HasInheritedSandbox(tab) || blanc::quiet::MediaHistory::Get(tab)->inherited_policy());
}
void CopyLocalFileGrant(content::WebContents* source, content::WebContents* copy);
void CopySyncExclusion(content::WebContents* source, content::WebContents* copy) {
  if (!IsEnabled() || !source || !copy ||
      source->GetBrowserContext() != copy->GetBrowserContext()) return;
  SetPinnedHome(copy, PinnedHome(source));
  CopyLocalFileGrant(source, copy);
  if (GroupPinned(source)) copy->SetUserData(kGroupPinKey, std::make_unique<GroupPinData>());
  if (HasInheritedDocumentPolicy(source))
    blanc::quiet::MediaHistory::Get(copy)->MarkInheritedPolicy();
}
bool HasInheritedSandbox(content::WebContents* tab) { return InheritedSandboxFlags(tab) != 0; }
std::string InheritedSandboxState(content::WebContents* tab) {
  const uint32_t flags = InheritedSandboxFlags(tab);
  return flags ? base::NumberToString(flags) : std::string();
}
uint32_t RestoredSandboxFlags(const std::map<std::string, std::string>& extra_data) {
  const auto saved = extra_data.find(kInheritedSandboxKey);
  if (saved == extra_data.end()) return 0;
  unsigned value = 0;
  if (!base::StringToUint(saved->second, &value) || !value || (value & ~kKnownSandboxFlags))
    return kKnownSandboxFlags;
  return value;
}
void RestoreInheritedSandbox(content::WebContents* tab, uint32_t flags) {
  if (!tab || !flags) return;
  tab->SetUserData(kInheritedSandboxKey, std::make_unique<InheritedSandboxData>(tab, flags));
}
void PreserveDiscardedTabState(content::WebContents* old_tab, content::WebContents* replacement) {
  if (!old_tab || !replacement || old_tab->GetBrowserContext() != replacement->GetBrowserContext()) return;
  RestoreInheritedSandbox(replacement, InheritedSandboxFlags(old_tab));
  SetPinnedHome(replacement, PinnedHome(old_tab));
  CopyLocalFileGrant(old_tab, replacement);
  if (GroupPinned(old_tab)) replacement->SetUserData(kGroupPinKey, std::make_unique<GroupPinData>());
  if (auto* name = static_cast<TabNameData*>(old_tab->GetUserData(kTabNameKey)))
    replacement->SetUserData(kTabNameKey, std::make_unique<TabNameData>(name->name));
  if (auto* shared = static_cast<TabNameData*>(old_tab->GetUserData(kSharedTabIdKey)))
    replacement->SetUserData(kSharedTabIdKey, std::make_unique<TabNameData>(shared->name));
  if (auto* replay = static_cast<TabNameData*>(old_tab->GetUserData(kSharedColdNavigationKey)))
    replacement->SetUserData(kSharedColdNavigationKey, std::make_unique<TabNameData>(replay->name));
  if (auto* identity = static_cast<TabIdentityData*>(old_tab->GetUserData(kTabIdentityKey)))
    replacement->SetUserData(kTabIdentityKey, std::make_unique<TabIdentityData>(identity->id));
  if (auto* split = static_cast<PersistentSplitData*>(old_tab->GetUserData(kPersistentSplitKey)))
    replacement->SetUserData(kPersistentSplitKey, std::make_unique<PersistentSplitData>(split->focused));
}
// Local HTML files (N15). A tab's grant is saved with its session, so a
// restored or reopened tab may load that one file again (the gate in
// blanc/common/local_file_gate.h checks it on disk before every load).
static_assert(std::string_view(kLocalFileGrantKey) == blanc::kLocalFileGrantKey);
std::string LocalFileGrant(content::WebContents* tab) {
  return tab && !tab->GetBrowserContext()->IsOffTheRecord() ? blanc::LocalFileGrantOf(tab) : std::string();
}
void SaveLocalFileGrant(content::WebContents* tab) {
  const auto grant = blanc::LocalFileGrantOf(tab);
  if (!tab || grant.empty() || tab->GetBrowserContext()->IsOffTheRecord()) return;
  if (auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(tab))
    if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
      service->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(tab), blanc::kLocalFileGrantKey, grant);
}
void CopyLocalFileGrant(content::WebContents* source, content::WebContents* copy) {
  if (const auto grant = blanc::LocalFileGrantOf(source); !grant.empty()) {
    blanc::SetLocalFileGrant(copy, GURL(grant), false);
    SaveLocalFileGrant(copy);
  }
}
void OpenGrantedLocalHtml(int tries, const GURL& canonical) {
  if (!canonical.is_valid() || !g_browser_process || g_browser_process->IsShuttingDown()) return;
  auto* browser = RouteWindow();
  // Opened while Blanc starts: wait for its first ordinary window, then make one.
  if (!browser && tries > 0) {
    base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
        base::BindOnce(&OpenGrantedLocalHtml, tries - 1, canonical), base::Milliseconds(250));
    return;
  }
  if (!browser) browser = EnsureRouteWindow();
  if (!browser) return;
  blanc::AddPendingLocalFileGrant(canonical);
  OpenRoutedURL(browser, canonical, false, false);
}
// The operating system's open-file path (Finder, Open With, a dropped Dock
// file): shipping's openLocalHtmlFiles. Only an existing, regular local HTML
// document opens, at its canonical address, in an ordinary tab that holds the
// grant for that one file. Anything else is refused.
void OpenLocalHtmlFile(const GURL& url) {
  if (!blanc::SupportedLocalHtmlUrl(url)) return;
  if (!blanc::LocalFileGrantSaver()) blanc::LocalFileGrantSaver() = base::BindRepeating(&SaveLocalFileGrant);
  base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE,
      {base::MayBlock(), base::TaskPriority::USER_VISIBLE},
      base::BindOnce(&blanc::CanonicalLocalHtmlUrl, url),
      base::BindOnce(&OpenGrantedLocalHtml, 40));
}
std::string PinnedHome(content::WebContents* tab) {
  auto* home = tab ? static_cast<TabNameData*>(tab->GetUserData(kPinnedHomeKey)) : nullptr;
  return home && ValidPinnedHome(GURL(home->name)) ? home->name : "";
}
void SetPinnedHome(content::WebContents* tab, const std::string& url) {
  if (!tab) return;
  const std::string home = ValidPinnedHome(GURL(url)) ? GURL(url).spec() : "";
  if (home.empty()) tab->RemoveUserData(kPinnedHomeKey);
  else tab->SetUserData(kPinnedHomeKey, std::make_unique<TabNameData>(home));
  if (tab->GetBrowserContext()->IsOffTheRecord()) return;
  if (auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(tab))
    if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
      service->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(tab), kPinnedHomeKey, home);
}
void ApplyPinnedHomesOnStartup(Profile* profile,
    std::vector<std::unique_ptr<sessions::SessionWindow>>* windows) {
  if (!IsEnabled() || profile->IsOffTheRecord() || ExitTypeService::GetLastSessionExitType(profile) != ExitType::kClean) return;
  for (auto& window : *windows) for (auto& tab : window->tabs) {
    const auto home = tab->extra_data.find(kPinnedHomeKey);
    const auto group_pin = tab->extra_data.find(kGroupPinKey);
    if ((!tab->pinned && (group_pin == tab->extra_data.end() || group_pin->second != "1")) ||
        home == tab->extra_data.end() || !ValidPinnedHome(GURL(home->second)) || tab->navigations.empty()) continue;
    // Fresh navigation, with the saved title for its loading placeholder.
    // Never replay the departed page's POST, referrer, form or page state at home.
    sessions::SerializedNavigationEntry nav;
    nav.set_index(0); nav.set_virtual_url(GURL(home->second));
    nav.set_title(tab->navigations[tab->normalized_navigation_index()].title());
    tab->navigations.clear(); tab->navigations.push_back(std::move(nav));
    tab->current_navigation_index = 0;
  }
}
bool GroupPinned(content::WebContents* tab) {
  return tab && tab->GetUserData(kGroupPinKey);
}
void SetGroupPinned(content::WebContents* tab, bool pinned) {
  if (!tab || GroupPinned(tab) == pinned) return;
  if (pinned) tab->SetUserData(kGroupPinKey, std::make_unique<GroupPinData>());
  else tab->RemoveUserData(kGroupPinKey);
  auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(tab);
  if (!browser || tab->GetBrowserContext()->IsOffTheRecord()) return;
  if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
    service->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(tab),
        kGroupPinKey, pinned ? "1" : "0");
}
std::string CustomTabName(content::WebContents* tab) {
  if (!IsEnabled() || !tab) return "";
  auto* data = static_cast<TabNameData*>(tab->GetUserData(kTabNameKey));
  return data ? data->name : "";
}
std::string SharedTabId(content::WebContents* tab) {
  if (!tab || tab->GetBrowserContext()->IsOffTheRecord()) return "";
  auto* data = static_cast<TabNameData*>(tab->GetUserData(kSharedTabIdKey));
  return data ? data->name : "";
}
std::string SharedColdNavigationToken(content::WebContents* tab) {
  if (!tab || tab->GetBrowserContext()->IsOffTheRecord()) return "";
  auto* data = static_cast<TabNameData*>(tab->GetUserData(kSharedColdNavigationKey));
  return data ? data->name : "";
}
void SetSharedColdNavigationToken(content::WebContents* tab, const std::string& token) {
  if (!tab || tab->GetBrowserContext()->IsOffTheRecord() || token.size() > 4096) return;
  tab->SetUserData(kSharedColdNavigationKey, std::make_unique<TabNameData>(token));
  if (auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(tab))
    if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
      service->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(tab), kSharedColdNavigationKey, token);
}
void SetSharedTabId(BrowserWindowInterface* browser, content::WebContents* tab,
                    const std::string& id) {
  if (!tab || !browser || tab->GetBrowserContext()->IsOffTheRecord() || SharedTabId(tab) == id ||
      (!id.empty() && (id.size() != 32 || !std::ranges::all_of(id, [](char c) {return base::IsHexDigit(c);})))) return;
  if (id.empty()) tab->RemoveUserData(kSharedTabIdKey);
  else tab->SetUserData(kSharedTabIdKey, std::make_unique<TabNameData>(id));
  if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
    service->AddTabExtraData(browser->GetSessionID(), sessions::SessionTabHelper::IdForTab(tab), kSharedTabIdKey, id);
}
void RestoreCustomTabName(content::WebContents* tab,
    const std::map<std::string, std::string>& extra_data) {
  if (!IsEnabled() || !tab || tab->GetBrowserContext()->IsOffTheRecord()) return;
  const auto home = extra_data.find(kPinnedHomeKey);
  SetPinnedHome(tab, home == extra_data.end() ? "" : home->second);
  if (const auto local = extra_data.find(blanc::kLocalFileGrantKey);
      local != extra_data.end() && blanc::SupportedLocalHtmlUrl(GURL(local->second))) {
    blanc::SetLocalFileGrant(tab, GURL(local->second), false);
    SaveLocalFileGrant(tab);
  }
  const auto shared = extra_data.find(kSharedTabIdKey);
  if (shared != extra_data.end() && !shared->second.empty())
    tab->SetUserData(kSharedTabIdKey, std::make_unique<TabNameData>(shared->second));
  else tab->RemoveUserData(kSharedTabIdKey);
  const auto replay = extra_data.find(kSharedColdNavigationKey);
  if (replay != extra_data.end() && replay->second.size() <= 4096)
    tab->SetUserData(kSharedColdNavigationKey, std::make_unique<TabNameData>(replay->second));
  else tab->RemoveUserData(kSharedColdNavigationKey);
  const auto group_pin = extra_data.find(kGroupPinKey);
  if (group_pin != extra_data.end() && group_pin->second == "1")
    tab->SetUserData(kGroupPinKey, std::make_unique<GroupPinData>());
  else tab->RemoveUserData(kGroupPinKey);
  const auto policy = extra_data.find(kInheritedDocumentPolicyKey);
  if (policy != extra_data.end() && policy->second != "0")
    blanc::quiet::MediaHistory::Get(tab)->MarkInheritedPolicy();
  const auto viewed = extra_data.find(kArchiveViewedKey);
  int64_t viewed_ms = 0;
  if (viewed != extra_data.end() && base::StringToInt64(viewed->second, &viewed_ms) && viewed_ms > 0)
    ArchiveViewed::Get(tab)->at = base::Time::FromMillisecondsSinceUnixEpoch(viewed_ms);
  const auto name = extra_data.find(kTabNameKey);
  const auto normalized = name == extra_data.end() ? std::nullopt
      : tab_names::Normalize(base::UTF8ToUTF16(name->second));
  // Replacement may reuse a WebContents with an unrelated previous name.
  // Missing metadata restores the page title; it must not retain that name.
  if (normalized) tab->SetUserData(kTabNameKey,
      std::make_unique<TabNameData>(base::UTF16ToUTF8(*normalized)));
  else tab->RemoveUserData(kTabNameKey);
}
std::string PersistentTabName(content::WebContents* tab) {
  return tab && !tab->GetBrowserContext()->IsOffTheRecord() ? CustomTabName(tab) : "";
}
bool RenameTab(BrowserWindowInterface* browser, content::WebContents* tab,
               const std::string& raw) {
  if (!IsIslandWindow(browser) || !tab ||
      browser->GetTabStripModel()->GetIndexOfWebContents(tab) < 0) return false;
  const auto change = tab_names::Resolve(tab->GetTitle(),
      base::UTF8ToUTF16(CustomTabName(tab)), base::UTF8ToUTF16(raw));
  if (!change) return false;
  const std::string name = *change ? base::UTF16ToUTF8(**change) : "";
  if (name.empty()) tab->RemoveUserData(kTabNameKey);
  else tab->SetUserData(kTabNameKey, std::make_unique<TabNameData>(name));
  if (!browser->GetProfile()->IsOffTheRecord()) {
    if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
      service->AddTabExtraData(browser->GetSessionID(),
          sessions::SessionTabHelper::IdForTab(tab), kTabNameKey, name);
  }
  return true;
}
std::string PersistentSplitState(content::WebContents* tab) {
  auto* data = static_cast<PersistentSplitData*>(tab->GetUserData(kPersistentSplitKey));
  return data ? (data->focused ? "2" : "1") : "0";
}
// PR993: numbered shortcuts select clusters when groups exist; otherwise a
// persistent split counts once, at its first pane. Cyclic next/previous still
// visits individual panes, matching the Electron reference.
std::map<std::string, std::string> ClosedBatchExtraData(content::WebContents* tab) {
  // A closed local HTML tab (N15) reopens with its grant, checked again on disk.
  std::map<std::string, std::string> extra;
  if (const auto grant = blanc::LocalFileGrantOf(tab); !grant.empty() && !tab->GetBrowserContext()->IsOffTheRecord())
    extra[blanc::kLocalFileGrantKey] = grant;
  auto* data = static_cast<ClosedBatchData*>(tab->GetUserData(kClosedBatchKey));
  if (!data) return extra;
  extra.insert({{kClosedBatchKey, data->id}, {kClosedBatchOrderKey, base::NumberToString(data->order)},
      {kClosedBatchActiveKey, data->active ? "1" : "0"}});
  return extra;
}
bool RestoreClosedSplitFromCommand(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return false;
  auto* service = ClosedService(browser->GetProfile());
  if (!service || !service->IsLoaded() || service->entries().empty()) return false;
  if (auto batch = RestoreClosedBatch(browser, service, *service->entries().front())) return true;
  if (RestoreHeldClosed(browser, service, service->entries().front()->id)) return true;
  if (RestorePartialSplit(browser, service, *service->entries().front()).has_value()) return true;
  const auto focus = ClosedSplitFocus(*service->entries().front());
  if (!focus) return false;
  auto* context = BrowserLiveTabContext::From(browser);
  if (!context) return false;
  const auto restored = RestoreEntry(service, context, service->entries().front()->id);
  if (restored) RestoreClosedSplitMetadata(browser, focus, *restored);
  return true;
}
bool ParkClosedTab(BrowserWindowInterface* browser, content::WebContents* tab) {
  if (!IsIslandWindow(browser) || !tab || blanc::private_tabs::IsPrivateTab(tab) ||
      tab->IsLoading() || !tab->GetPrimaryMainFrame()->IsRenderFrameLive() ||
      !tab->GetLastCommittedURL().SchemeIsHTTPOrHTTPS() || TabIsCapturing(tab) ||
      tab->NeedToFireBeforeUnloadOrUnloadEvents() || HasInheritedSandbox(tab) ||
      HasInheritedDocumentPolicy(tab) || tab->GetOpener() || OpenedAnotherPage(tab) ||
      HasSplitPresentation(tab)) return false;
  auto* model = browser->GetTabStripModel();
  const int at = model->GetIndexOfWebContents(tab);
  if (at < 0 || model->count() <= 1 || model->GetTabGroupForTab(at)) return false;
  auto* permissions = permissions::PermissionRequestManager::FromWebContents(tab);
  if (permissions && permissions->IsRequestInProgress()) return false;
  auto* service = ClosedService(browser->GetProfile());
  if (!service || !service->IsLoaded()) return false;
  auto* hold = SpaceHold::Open(browser->GetProfile(), browser->GetWindow()->GetBounds());
  if (!hold) return false;
  const auto entry = service->CreateHistoricalTab(sessions::ContentLiveTab::GetOrCreateForWebContents(tab), at);
  if (!entry) return false;
  hold->TakeClosed(entry->id(), browser->GetSessionID().id(), model, at);
  return true;
}

namespace {
Owner* OwnerOfTab(content::WebContents* source) {
  for (auto* owner : Owner::Live())
    if (owner->browser->GetTabStripModel()->GetIndexOfWebContents(source) != TabStripModel::kNoTab) return owner;
  return nullptr;
}
}  // namespace
void RememberLinkRouteSource(content::WebContents* source, content::RenderFrameHost* frame,
                             content::WebContents* created, const GURL& url) {
  if (!source || !frame || !created || frame != source->GetPrimaryMainFrame() ||
      source->GetBrowserContext()->IsOffTheRecord() || HasInheritedDocumentPolicy(source) ||
      frame->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) return;
  created->SetUserData(kLinkRouteSource, std::make_unique<LinkRouteSource>(source, frame, url));
}
void ConfirmLinkRouteActivation(content::WebContents* created) {
  if (created) created->SetUserData(kLinkRouteActivation, std::make_unique<base::SupportsUserData::Data>());
}
bool RouteNewTabLink(NavigateParams* params) {
  if (!g_browser_process || !g_browser_process->local_state() ||
      !g_browser_process->local_state()->GetBoolean(kLinkRoutesInAppPref) ||
      !params || !params->source_contents || !params->original_user_gesture || params->post_data ||
      (params->disposition != WindowOpenDisposition::kNewForegroundTab && params->disposition != WindowOpenDisposition::kNewBackgroundTab)) return false;
  auto* source = params->source_contents.get();
  auto* owner = OwnerOfTab(source);
  if (!owner || owner->space_busy || source->GetBrowserContext()->IsOffTheRecord() || HasInheritedDocumentPolicy(source)) return false;
  content::RenderFrameHost* frame = nullptr;
  if (params->contents_to_insert) {
    auto* proof = static_cast<LinkRouteSource*>(params->contents_to_insert->GetUserData(kLinkRouteSource));
    if (!proof || !params->contents_to_insert->GetUserData(kLinkRouteActivation) ||
        proof->source.get() != source || proof->url != params->url) return false;
    frame = proof->document.AsRenderFrameHostIfValid();
  } else if (params->initiator_frame_token) {
    frame = content::RenderFrameHost::FromFrameToken(content::GlobalRenderFrameHostToken(params->initiator_process_id, *params->initiator_frame_token));
  } else if (params->started_from_context_menu) frame = source->GetPrimaryMainFrame();
  if (!frame || frame != source->GetPrimaryMainFrame() || frame->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) return false;
  const auto rule = MatchingLinkRoute(params->url);
  return rule && BeginLinkRoute(params->url, *rule, owner->browser.get(), params->disposition == WindowOpenDisposition::kNewBackgroundTab);
}
bool IsMiniWindow(BrowserWindowInterface* browser) { return MiniState(browser) != nullptr; }
void OpenMiniWindow() { CreateMiniWindow(); }

bool OpenExternalLink(const GURL& url, bool startup_complete, bool trusted) {
  // A blanc-import: link is a tab handoff (N20), never a page to load.
  if (IsEnabled() && TabHandoff::Get()->Queue(url, startup_complete)) return true;
  // A local file never reaches Chromium's own startup tabs: Blanc opens a
  // supported HTML document itself and drops everything else (N15).
  if (url.SchemeIsFile() && IsEnabled()) { OpenLocalHtmlFile(url); return true; }
  if (!g_browser_process || !g_browser_process->local_state() || !g_browser_process->profile_manager() || !url.SchemeIsHTTPOrHTTPS()) return false;
  if (const auto rule = MatchingLinkRoute(url); rule && BeginLinkRoute(url, *rule, nullptr, false)) return true;
  auto* browser = RouteWindow();
  if (trusted && (startup_complete || browser) && OpenLinkInMiniWindow(url)) return true;
  if (!browser && !MiniWindows().empty()) browser = EnsureRouteWindow();
  if (!browser) return false; // Native startup retains ownership if no ordinary window exists yet.
  OpenRoutedURL(browser, url, false, false);
  return true;
}
bool ClaimStartupLink(const GURL& url) {
  if (!g_browser_process || !g_browser_process->local_state() || !g_browser_process->profile_manager() ||
      !url.SchemeIsHTTPOrHTTPS()) return false;
  if (const auto rule = MatchingLinkRoute(url); rule && BeginLinkRoute(url, *rule, nullptr, false)) return true;
  return OpenLinkInMiniWindow(url);
}
base::DictValue RouteActiveSite(BrowserWindowInterface* browser, const std::string& mode) {
  if (!browser || (mode != "on" && mode != "off" && mode != "toggle")) return base::DictValue().Set("ok", false).Set("error", "unavailable");
  auto* page = browser->GetTabStripModel()->GetActiveWebContents();
  if (!page || page->GetBrowserContext()->IsOffTheRecord() || HasInheritedDocumentPolicy(page) ||
      page->GetPrimaryMainFrame()->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) return base::DictValue().Set("ok", false).Set("error", "unavailable");
  const auto host = NormalizeRouteDomain(page->GetLastCommittedURL().spec());
  if (host.empty()) return base::DictValue().Set("ok", false).Set("error", "unavailable");
  auto rows = ReadLinkRoutes();
  const auto matches = [&](const auto& value) {
    const auto& match = *value.GetDict().FindDict("match");
    return *match.FindString("kind") == "domain" && *match.FindString("value") == host;
  };
  auto first = std::ranges::find_if(rows, matches);
  const auto profile = RouteProfileId(browser->GetProfile()), space = WindowSpace(browser);
  bool here = false;
  if (first != rows.end()) {
    const auto& target = *first->GetDict().FindDict("destination"); const auto* prior_space = target.FindString("spaceId");
    here = *target.FindString("profileId") == profile && (prior_space ? *prior_space : "") == space && !target.FindBool("private").value_or(false);
  }
  const bool on = mode == "on" || (mode == "toggle" && !here);
  if (!on) rows.EraseIf(matches);
  else {
    auto destination = base::DictValue().Set("profileId", profile).Set("spaceId", space.empty() ? base::Value() : base::Value(space)).Set("private", false);
    if (first != rows.end()) first->GetDict().Set("destination", std::move(destination));
    else {
      if (rows.size() >= 50) return base::DictValue().Set("ok", false).Set("error", "limit");
      base::ListValue next;
      next.Append(base::DictValue().Set("id", base::Uuid::GenerateRandomV4().AsLowercaseString())
          .Set("match", base::DictValue().Set("kind", "domain").Set("value", host)).Set("destination", std::move(destination)));
      for (auto& row : rows) next.Append(std::move(row));
      rows = std::move(next);
    }
  }
  return base::DictValue().Set("ok", WriteLinkRoutes(rows)).Set("host", host).Set("on", on);
}

std::u16string LinkSpaceLabel(bool fresh) {
  const std::string_view key = fresh ? "blancLinkNewSpace" : "blancOpenLinkInSpace";
  for (const auto& text : blanc::settings::ForLocale(g_browser_process->GetApplicationLocale()))
    if (text.name == key) return std::u16string(text.value);
  return fresh ? u"New Space…" : u"Open Link in Space";
}
std::vector<std::pair<std::string, std::u16string>> LinkSpaceTargets(content::WebContents* source,
    content::RenderFrameHost* frame, const GURL& url) {
  auto* owner = OwnerOfTab(source);
  if (!owner || !frame || content::WebContents::FromRenderFrameHost(frame) != source ||
      owner->space_busy || owner->space_expected || source->GetBrowserContext()->IsOffTheRecord() ||
      !url.SchemeIsHTTPOrHTTPS() || url.has_username() || url.has_password() || url.spec().size() > 8192 ||
      HasInheritedDocumentPolicy(source) || frame->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) return {};
  const auto& meta = owner->browser->GetProfile()->GetPrefs()->GetDict(kSpacesMetaPref);
  const auto* order = meta.FindList("order"); const auto* items = meta.FindDict("items");
  if (!order || order->empty() || !items) return {};
  std::vector<std::pair<std::string, std::u16string>> result;
  for (const auto& id : *order) {
    if (!id.is_string() || id.GetString() == owner->space_name) continue;
    const auto* item = items->FindDict(id.GetString()); const auto* name = item ? item->FindString("name") : nullptr;
    if (name && result.size() < 25) result.emplace_back(id.GetString(), base::UTF8ToUTF16(*name));
  }
  if (order->size() < 25) result.emplace_back("new", LinkSpaceLabel(true));
  return result;
}
void OpenLinkInSpace(content::WebContents* source, content::RenderFrameHost* frame,
                     const GURL& url, const std::u16string& title, const std::string& destination) {
  const auto choices = LinkSpaceTargets(source, frame, url);
  if (!std::ranges::any_of(choices, [&](const auto& choice) {return choice.first == destination;})) return;
  auto* owner = OwnerOfTab(source);
  owner->space_link_token = base::Uuid::GenerateRandomV4().AsLowercaseString();
  owner->space_link_url = url; owner->space_link_title = base::UTF16ToUTF8(title.substr(0, 512));
  if (owner->space_link_title.empty()) owner->space_link_title = url.spec();
  owner->space_link_source = source->GetWeakPtr(); owner->space_link_document = frame->GetWeakDocumentPtr();
  owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.offerSpaceLink(" + base::UTF8ToUTF16(base::GetQuotedJSONString(owner->space_link_token)) + u"," +
      base::UTF8ToUTF16(base::GetQuotedJSONString(owner->space_link_title)) + u"," +
      base::UTF8ToUTF16(base::GetQuotedJSONString(destination)) + u")", base::NullCallback());
}

bool CanOpenLinkInGlance(content::WebContents* source, const GURL& url) {
  return IsEnabled() && source && url.SchemeIsHTTPOrHTTPS() && OwnerOfTab(source);
}
std::u16string OpenLinkInGlanceLabel() {
  for (const auto& string : blanc::settings::ForLocale(g_browser_process->GetApplicationLocale()))
    if (string.name == "blancOpenLinkInGlance") return std::u16string(string.value);
  return u"Open Link in Glance";
}
void OpenLinkInGlance(content::WebContents* source, const GURL& url) {
  auto* owner = OwnerOfTab(source);
  if (!owner || !owner->view || !url.SchemeIsHTTPOrHTTPS()) return;
  owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.api.openLinkInGlance(" +
          base::UTF8ToUTF16(base::GetQuotedJSONString(url.spec())) + u")", base::NullCallback());
}

bool ToggleGlance(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser)) return false;
  for (auto* owner : Owner::Live()) {
    if (owner->browser != browser || !owner->view) continue;
    owner->view->GetWebContents()->GetPrimaryMainFrame()->ExecuteJavaScript(
        u"window.BlancPrototypeHost?.toggleGlance()", base::NullCallback());
    return true;
  }
  return false;
}

bool SelectIslandSlot(BrowserWindowInterface* browser, int slot) {
  if (!IsIslandWindow(browser)) return false;
  auto* model = browser->GetTabStripModel();
  if (slot < 0 || slot > 8 || model->empty()) return true;
  const bool grouped = !GroupsInOrder(model).empty();
  std::vector<int> slots;
  std::optional<tab_groups::TabGroupId> previous_group;
  bool loose = false;
  bool pins = false;
  for (int i = 0; i < model->count(); ++i) {
    const auto group = model->GetTabGroupForTab(i);
    if (grouped) {
      if (group) {
        if (group != previous_group) slots.push_back(i);
        loose = false;
      } else if (TabPinned(model, i)) {
        if (!pins) slots.insert(slots.begin(), i);
        pins = true; loose = false;
      } else {
        if (!loose) slots.push_back(i);
        loose = true;
      }
      previous_group = group;
    } else {
      const auto split = model->GetSplitForTab(i);
      if (split && model->GetWebContentsAt(i)->GetUserData(kPersistentSplitKey) &&
          i != static_cast<int>(model->GetSplitData(*split)->GetIndexRange().start())) continue;
      slots.push_back(i);
    }
  }
  if (slots.empty()) return true;
  if (!grouped && slot == 8) slot = static_cast<int>(slots.size()) - 1;
  if (slot >= static_cast<int>(slots.size())) return true;
  const int index = slots[slot];
  if (auto group = model->GetTabGroupForTab(index)) {
    const auto* visual = model->group_model()->GetTabGroup(*group)->visual_data();
    model->ChangeTabGroupVisuals(*group, tab_groups::TabGroupVisualData(visual->title(), visual->color(), false));
  }
  model->ActivateTabAt(index);
  return true;
}
namespace {
// Shipping's clusterSlots: ungrouped pinned tabs first, then each group and
// each run of loose tabs in tab order, the order ⌘1–9 uses with groups.
std::vector<std::vector<int>> IslandClusters(TabStripModel* model) {
  std::vector<int> pins;
  std::vector<std::vector<int>> clusters;
  std::optional<tab_groups::TabGroupId> previous_group;
  bool loose = false;
  for (int i = 0; i < model->count(); ++i) {
    const auto group = model->GetTabGroupForTab(i);
    if (group) {
      if (group != previous_group) clusters.emplace_back();
      clusters.back().push_back(i);
      loose = false;
    } else if (TabPinned(model, i)) {
      pins.push_back(i);
      loose = false;
    } else {
      if (!loose) clusters.emplace_back();
      clusters.back().push_back(i);
      loose = true;
    }
    previous_group = group;
  }
  if (!pins.empty()) clusters.insert(clusters.begin(), std::move(pins));
  return clusters;
}
// The most recently active tab of |indices| other than |except| that was
// ever active, or -1.
int MostRecentlyActive(TabStripModel* model, const std::vector<int>& indices, int except) {
  int best = -1;
  base::TimeTicks best_at;
  for (int i : indices) {
    const auto at = model->GetWebContentsAt(i)->GetLastActiveTimeTicks();
    if (i == except || at.is_null()) continue;
    if (best < 0 || at > best_at) { best = i; best_at = at; }
  }
  return best;
}
// ⌥⌘Z: the tab used before this one (shipping's switchToLastActiveTab).
void SwitchToLastActiveTab(TabStripModel* model) {
  std::vector<int> all(model->count());
  std::iota(all.begin(), all.end(), 0);
  const int target = MostRecentlyActive(model, all, model->active_index());
  if (target >= 0) model->ActivateTabAt(target);
}
// ⌥⌘→/←: the next or previous tab in the active tab's cluster, wrapping
// (shipping's cycleTabInCluster).
void CycleTabInCluster(TabStripModel* model, int direction) {
  const int active = model->active_index();
  for (const auto& cluster : IslandClusters(model)) {
    const auto at = std::ranges::find(cluster, active);
    if (at == cluster.end()) continue;
    const int n = static_cast<int>(cluster.size());
    if (n > 1) model->ActivateTabAt(cluster[(static_cast<int>(at - cluster.begin()) + direction + n) % n]);
    return;
  }
}
// ⌥⌘↓/↑: the next or previous cluster, wrapping, landing on its most recently
// used tab and unfolding a collapsed group (shipping's cycleCluster).
void CycleCluster(TabStripModel* model, int direction) {
  const auto clusters = IslandClusters(model);
  const int count = static_cast<int>(clusters.size());
  if (count < 2) return;
  const auto from = std::ranges::find_if(clusters, [&](const auto& cluster) {
    return std::ranges::find(cluster, model->active_index()) != cluster.end();
  });
  if (from == clusters.end()) return;
  const auto& target = clusters[(static_cast<int>(from - clusters.begin()) + direction + count) % count];
  int index = MostRecentlyActive(model, target, -1);
  if (index < 0) index = target.front();
  if (auto group = model->GetTabGroupForTab(index)) {
    const auto* visual = model->group_model()->GetTabGroup(*group)->visual_data();
    if (visual->is_collapsed())
      model->ChangeTabGroupVisuals(*group, tab_groups::TabGroupVisualData(visual->title(), visual->color(), false));
  }
  model->ActivateTabAt(index);
}
}  // namespace
// Shipping's shortcuts that Chromium has no key for (blanc_shortcuts.h).
bool RunBlancShortcut(gfx::NativeWindow window, std::string_view id, bool repeat) {
  auto* view = BrowserView::GetBrowserViewForNativeWindow(window);
  BrowserWindowInterface* browser = view ? view->browser() : nullptr;
  if (!browser || !IsIslandWindow(browser)) return false;
  // Held keys are consumed without repeating, as shipping's.
  if (repeat) return true;
  auto* model = browser->GetTabStripModel();
  if (id == "toggle-vertical-tabs") {
    ToggleTabLayout(browser);
  } else if (id == "settings" || id == "downloads") {
    OpenUtilitySheet(browser, id);
  } else if (id == "toggle-island-autohide") {
    auto* prefs = browser->GetProfile()->GetOriginalProfile()->GetPrefs();
    const std::string pref(blanc::island_autohide::kPref);
    prefs->SetBoolean(pref, !prefs->GetBoolean(pref));
  } else if (model->empty()) {
    return true;
  } else if (id == "switch-last-active-tab") {
    SwitchToLastActiveTab(model);
  } else if (id == "next-tab-in-group" || id == "previous-tab-in-group") {
    CycleTabInCluster(model, id.front() == 'n' ? 1 : -1);
  } else if (id == "next-group" || id == "previous-group") {
    CycleCluster(model, id.front() == 'n' ? 1 : -1);
  } else if (id == "copy-link" || id == "copy-clean-link" || id == "show-shortcuts") {
    // The Island's own copy (with its "Link copied" notice) and shortcuts sheet.
    auto* island = static_cast<views::WebView*>(IslandViewIn(view));
    auto* host = island ? island->GetWebContents() : nullptr;
    if (!host || host->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
        !host->GetPrimaryMainFrame()->IsRenderFrameLive()) return true;
    host->GetPrimaryMainFrame()->ExecuteJavaScript(
        id == "show-shortcuts" ? u"window.BlancPrototypeHost?.openSheet('shortcuts')"
        : id == "copy-link"    ? u"window.BlancPrototypeHost?.api.copyActiveLink(false)"
                               : u"window.BlancPrototypeHost?.api.copyActiveLink(true)",
        base::NullCallback());
  }
  return true;
}
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
namespace {
// Keep these menu-only IDs out of Chromium's browser command dispatcher.
// SimpleMenuModel's delegate enables rows by default. Selecting a reference
// just closes the menu.
class ShortcutsMenu final : public ui::SimpleMenuModel, public ui::SimpleMenuModel::Delegate {
 public:
  explicit ShortcutsMenu(BrowserWindowInterface* browser)
      : SimpleMenuModel(this), browser_(browser->GetWeakPtr()) {
    const auto& labels = blanc::menu::ForLocale(g_browser_process->GetApplicationLocale());
    int command = kShowAll + 1;
    // Preserve the literal ampersand in "Search & Commands" for Views and
    // screen readers. The Island runs the app menu with HAS_MNEMONICS.
    for (auto row : labels.aura_shortcut_rows)
      AddItem(command++, ui::EscapeMenuLabelAmpersands(std::u16string(row)));
    AddSeparator(ui::NORMAL_SEPARATOR);
    AddItem(kShowAll, std::u16string(labels.show_all_shortcuts));
  }

  bool GetAcceleratorForCommandId(int command, ui::Accelerator* accelerator) const override {
    return command == kShowAll && blanc::GetShortcutAccelerator("show-shortcuts", accelerator);
  }

  void ExecuteCommand(int command, int) override {
    if (command != kShowAll || !browser_ || browser_->IsDeleteScheduled()) return;
    auto* window = browser_->GetWindow();
    if (!window) return;
    if (auto* native = window->GetNativeWindow())
      RunBlancShortcut(native, "show-shortcuts", /*repeat=*/false);
  }

 private:
  static constexpr int kShowAll = kShortcutsMenuCommand + 1;
  static_assert(kShowAll + blanc::menu::kLabels_en.aura_shortcut_rows.size() < IDC_FIRST_UNBOUNDED_MENU);
  const base::WeakPtr<BrowserWindowInterface> browser_;
};
}  // namespace

std::unique_ptr<ui::SimpleMenuModel> CreateShortcutsMenu(BrowserWindowInterface* browser) {
  return std::make_unique<ShortcutsMenu>(browser);
}
#endif

bool IsPersistentSplitTab(content::WebContents* tab) {
  return IsEnabled() && !tab->GetBrowserContext()->IsOffTheRecord() && tab->GetUserData(kPersistentSplitKey);
}
// A page command (zoom, Back, Forward, Reload, Stop) while focus is in a
// Glance over a split goes to the Glance page, as shipping's commands follow
// focus into the card (#1441). Find follows through the Island's focused tab.
// Chromium 158 runs browser commands through its actions
// (features::ShouldUseActionsForBrowserCommands), so the menu and keyboard no
// longer reach BrowserCommandController::HandleCommandWithDisposition, where
// patches 0011, 0012, 0019, 0076 and 0086 answer these commands. They are
// answered here instead, from the one call every command still passes
// (ExecuteForFocusedGlance below, patch 0074).
bool ExecuteIslandCommand(BrowserWindowInterface* browser, int command_id) {
  if (!IsIslandWindow(browser)) return false;
  switch (command_id) {
    case IDC_NEW_INCOGNITO_WINDOW:
      // Owner, 2026-11-02: a private tab in this window, never an incognito
      // window; an unused private Start Page is used first (#1505).
      if (browser->GetProfile()->IsOffTheRecord()) return false;
      if (!ReuseNewTab(browser, /*is_private=*/true)) NewPrivateTab(browser, GURL());
      return true;
    case IDC_SHOW_BOOKMARK_MANAGER: return OpenUtilitySheet(browser, "bookmarks");
    case IDC_SHOW_HISTORY: return OpenUtilitySheet(browser, "history");
    case IDC_SHOW_DOWNLOADS: return OpenUtilitySheet(browser, "downloads");
    case IDC_OPTIONS: return OpenUtilitySheet(browser, "settings");
    case IDC_ABOUT: return OpenUtilitySheet(browser, "about");
    default: return false;
  }
}

bool ExecuteForFocusedGlance(BrowserWindowInterface* browser, int command_id) {
  if (!IsEnabled() || !browser) return false;
  if (ExecuteIslandCommand(browser, command_id)) return true;
  for (auto* owner : Owner::Live()) {
    if (owner->browser != browser || owner->overlay_glance < 0 || !owner->overlay_focused) continue;
    auto* target = owner->CommandTarget();
    if (!target || target == browser->GetTabStripModel()->GetActiveWebContents()) return false;
    auto& controller = target->GetController();
    switch (command_id) {
      case IDC_ZOOM_PLUS: zoom::PageZoom::Zoom(target, content::PAGE_ZOOM_IN); return true;
      case IDC_ZOOM_MINUS: zoom::PageZoom::Zoom(target, content::PAGE_ZOOM_OUT); return true;
      case IDC_ZOOM_NORMAL: zoom::PageZoom::Zoom(target, content::PAGE_ZOOM_RESET); return true;
      case IDC_BACK: if (controller.CanGoBack()) controller.GoBack(); return true;
      case IDC_FORWARD: if (controller.CanGoForward()) controller.GoForward(); return true;
      case IDC_RELOAD: controller.Reload(content::ReloadType::NORMAL, true); return true;
      case IDC_RELOAD_BYPASSING_CACHE:
      case IDC_RELOAD_CLEARING_CACHE: controller.Reload(content::ReloadType::BYPASSING_CACHE, true); return true;
      case IDC_STOP: target->Stop(); return true;
      default: return false;
    }
  }
  return false;
}
// Chromium is about to show `contents` in one of its own content views: a
// Glance over a split that holds it lets it go first (a page can be in one
// view only), and ends.
void ReleaseOverlayGlance(content::WebContents* contents) {
  if (!contents) return;
  for (auto* owner : std::set<Owner*>(Owner::Live()))
    if (auto* view = OverlayGlanceView(owner); view && view->web_contents() == contents) EndOverlayGlance(owner, false);
}
bool HasSplitPresentation(content::WebContents* tab) {
  // Presentation markers also exist in private windows; this performs no I/O.
  if (!IsEnabled() || !tab) return false;
  if (tab->GetUserData(kPersistentSplitKey)) return true;
  // A Glance's two pages keep no split padding either.
  const int id = sessions::SessionTabHelper::IdForTab(tab).id();
  for (auto* owner : Owner::Live())
    if (owner->glance_opening || (owner->glance_main >= 0 && (id == owner->glance_main || id == owner->glance_reference)))
      return true;
  return false;
}
std::string TabIdentity(content::WebContents* tab) {
  if (!IsEnabled() || tab->GetBrowserContext()->IsOffTheRecord()) return "";
  auto* data = static_cast<TabIdentityData*>(tab->GetUserData(kTabIdentityKey));
  if (!data) {
    tab->SetUserData(kTabIdentityKey, std::make_unique<TabIdentityData>(
        base::Uuid::GenerateRandomV4().AsLowercaseString()));
    data = static_cast<TabIdentityData*>(tab->GetUserData(kTabIdentityKey));
  }
  return data->id;
}
void RestoreTabIdentity(content::WebContents* tab,
    const std::map<std::string, std::string>& extra_data) {
  if (!IsEnabled() || tab->GetBrowserContext()->IsOffTheRecord()) return;
  if (auto split = extra_data.find(kPersistentSplitKey); split != extra_data.end() && (split->second == "1" || split->second == "2"))
    tab->SetUserData(kPersistentSplitKey, std::make_unique<PersistentSplitData>(split->second == "2"));
  RestoreCustomTabName(tab, extra_data);
  const auto it = extra_data.find(kTabIdentityKey);
  if (it != extra_data.end() && base::Uuid::ParseLowercase(it->second).is_valid())
    tab->SetUserData(kTabIdentityKey, std::make_unique<TabIdentityData>(it->second));
}
std::string WindowIdentity(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return "";
  auto& states = WindowIdentities();
  auto found = states.find(browser);
  if (found != states.end()) return found->second.id;
  // Missing restored identity must not become a newly invented match.
  std::string id = browser->CreatedBySessionRestore() ? "" : base::Uuid::GenerateRandomV4().AsLowercaseString();
  states.emplace(browser, WindowIdentityState{browser->GetWeakPtr(), id, "", {}});
  return id;
}
std::string WindowSpace(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return "";
  auto& states = WindowIdentities();
  const auto found = states.find(browser);
  return found == states.end() ? "" : found->second.space;
}
void SetWindowSpace(BrowserWindowInterface* browser, const std::string& name) {
  if (IsMiniWindow(browser) || WindowIdentity(browser).empty() || name.size() > 120) return;
  auto& state = WindowIdentities().at(browser);
  if (state.space == name) return;
  state.space = name;
  if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
    service->AddWindowExtraData(browser->GetSessionID(), kWindowSpaceKey, name);
}
std::string WindowSharedGroups(BrowserWindowInterface* browser) {
  if (WindowIdentity(browser).empty()) return "";
  auto& groups = WindowIdentities().at(browser).groups;
  // Only visible native groups belong to this session window. During restore
  // keep the yet-to-be-remapped keys until every saved group has been created.
  if (!SessionRestore::IsRestoring(browser->GetProfile())) {
    std::set<std::string> live;
    for (const auto& group : GroupsInOrder(browser->GetTabStripModel())) live.insert(group.ToString());
    std::erase_if(groups, [&](const auto& pair) {return !live.contains(pair.first);});
  }
  base::DictValue value;
  for (const auto& [local, shared] : groups) value.Set(local, shared);
  return base::WriteJson(value).value_or("{}");
}
std::string WindowSharedGroup(BrowserWindowInterface* browser, const std::string& local) {
  if (WindowIdentity(browser).empty()) return "";
  const auto& groups = WindowIdentities().at(browser).groups;
  const auto found = groups.find(local);
  return found == groups.end() ? "" : found->second;
}
void SetWindowSharedGroup(BrowserWindowInterface* browser, const std::string& local, const std::string& shared) {
  const auto valid = [](const std::string& id) {return id.size() == 32 && std::ranges::all_of(id, [](char c) {return base::IsHexDigit(c);});};
  if (WindowIdentity(browser).empty() || !valid(local) || !valid(shared)) return;
  auto& groups = WindowIdentities().at(browser).groups;
  if (auto found = groups.find(local); found != groups.end() && found->second == shared) return;
  groups[local] = shared;
  if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
    service->AddWindowExtraData(browser->GetSessionID(), kWindowSharedGroupsKey, WindowSharedGroups(browser));
}
void ClearWindowSharedGroups(BrowserWindowInterface* browser) {
  if (WindowIdentity(browser).empty()) return;
  auto& groups = WindowIdentities().at(browser).groups;
  if (groups.empty()) return;
  groups.clear();
  if (auto* service = SessionServiceFactory::GetForProfile(browser->GetProfile()))
    service->AddWindowExtraData(browser->GetSessionID(), kWindowSharedGroupsKey, WindowSharedGroups(browser));
}
void RemapWindowSharedGroup(BrowserWindowInterface* browser, const std::string& previous, const std::string& current) {
  const auto shared = WindowSharedGroup(browser, previous);
  if (shared.empty()) return;
  if (previous != current) WindowIdentities().at(browser).groups.erase(previous);
  SetWindowSharedGroup(browser, current, shared);
}
void ReadSharedSessionPlan(Profile* profile,
    base::OnceCallback<void(std::string)> ready) {
  auto* service = IsEnabled() ? blanc::DesktopSyncService::ForProfile(profile) : nullptr;
  if (!service) {std::move(ready).Run("[]"); return;}
  service->Call("desktop.spaces.coldRestore", "[]", base::BindOnce(
      [](base::OnceCallback<void(std::string)> ready, bool ok, const std::string& json) {
        std::move(ready).Run(ok ? json : "[]");
      }, std::move(ready)));
}
void ApplySharedSessionPlan(
    std::vector<std::unique_ptr<sessions::SessionWindow>>* windows,
    std::string_view json_plans) {
  const auto plans = base::JSONReader::ReadList(json_plans, base::JSON_PARSE_RFC);
  if (plans) for (auto& window : *windows) {
    if (window->type != sessions::SessionWindow::TYPE_NORMAL || window->tabs.empty()) continue;
    const auto identity = window->extra_data.find(kWindowIdentityKey);
    if (identity == window->extra_data.end()) continue;
    std::set<std::string> closed;
    for (const auto& plan : *plans) {
      if (!plan.is_dict()) continue;
      const auto* id = plan.GetDict().FindString("windowId");
      const auto* tabs = plan.GetDict().FindList("tabIds");
      if (!id || *id != identity->second || !tabs) continue;
      // The receipt is durable before native acknowledgement. Recover group
      // identities from it too if the session checkpoint lagged behind a crash.
      if (const auto* bindings = plan.GetDict().FindDict("groupBindings"); bindings && bindings->size() <= 400) {
        base::DictValue groups;
        if (auto saved = window->extra_data.find(kWindowSharedGroupsKey); saved != window->extra_data.end())
          if (auto parsed = base::JSONReader::ReadDict(saved->second, base::JSON_PARSE_RFC)) groups = std::move(*parsed);
        for (const auto& tab : window->tabs) if (tab->group) {
          const std::string local = tab->group->ToString();
          std::string shared = local;
          std::set<std::string> seen;
          while (seen.insert(shared).second) {
            const auto* next = bindings->FindString(shared);
            if (!next || *next == shared) break;
            if (seen.contains(*next)) {shared = local; break;}
            shared = *next;
          }
          if (shared != local && shared.size() == 32 &&
              std::ranges::all_of(shared, [](char c) {return base::IsHexDigit(c);})) groups.Set(local, shared);
        }
        window->extra_data[kWindowSharedGroupsKey] = base::WriteJson(groups).value_or("{}");
      }
      for (const auto& tab : *tabs) if (tab.is_string() && tab.GetString().size() == 32) closed.insert(tab.GetString());
      const auto* navigations = plan.GetDict().FindList("navigations");
      if (!navigations) continue;
      for (const auto& value : *navigations) {
        if (!value.is_dict()) continue;
        const auto& row = value.GetDict();
        const auto* shared = row.FindString("id"), *from = row.FindString("from"), *url = row.FindString("url"),
            *token = row.FindString("token"), *title = row.FindString("title");
        if (!shared || !from || !url || !token || token->size() > 4096 ||
            !GURL(*url).SchemeIsHTTPOrHTTPS() || GURL(*url).has_username() || GURL(*url).has_password()) continue;
        for (auto& tab : window->tabs) {
          const auto bound = tab->extra_data.find(kSharedTabIdKey);
          if (bound == tab->extra_data.end() || bound->second != *shared || tab->navigations.empty()) continue;
          const auto done = tab->extra_data.find(kSharedColdNavigationKey);
          if (done != tab->extra_data.end() && done->second == *token) continue;
          const int at = tab->normalized_navigation_index();
          if (tab->navigations[at].virtual_url() != GURL(*from)) continue;
          // A fresh navigation record must not carry the old document's
          // serialized form state, POST body, referrer or pending page state.
          sessions::SerializedNavigationEntry nav;
          nav.set_index(at + 1); nav.set_virtual_url(GURL(*url));
          if (title) nav.set_title(base::UTF8ToUTF16(*title));
          tab->navigations.resize(at + 1); tab->navigations.push_back(std::move(nav));
          tab->current_navigation_index = at + 1;
          tab->extra_data[kSharedColdNavigationKey] = *token;
        }
      }
    }
    int selected = std::clamp(window->selected_tab_index, 0, static_cast<int>(window->tabs.size()) - 1);
    const auto remove = [&](const auto& tab) {
      const auto shared = tab->extra_data.find(kSharedTabIdKey);
      return shared != tab->extra_data.end() && closed.contains(shared->second);
    };
    int removed_before = 0;
    for (int i = 0; i < selected; ++i) if (remove(window->tabs[i])) ++removed_before;
    if (std::ranges::all_of(window->tabs, remove)) {
      // Chromium requires one session record per normal window. Keep a
      // neutral fresh tab, with none of the closed page's identity/state.
      auto blank = std::make_unique<sessions::SessionTab>();
      blank->window_id = window->window_id;
      blank->tab_id = window->tabs.front()->tab_id;
      sessions::SerializedNavigationEntry nav;
      nav.set_index(0); nav.set_virtual_url(GURL("chrome://newtab/"));
      blank->navigations.push_back(std::move(nav));
      blank->current_navigation_index = 0;
      window->tabs.clear(); window->tabs.push_back(std::move(blank));
    } else std::erase_if(window->tabs, remove);
    window->selected_tab_index = std::clamp(selected - removed_before, 0, static_cast<int>(window->tabs.size()) - 1);
  }
}

void RestoreWindowIdentity(BrowserWindowInterface* browser,
    const std::map<std::string, std::string>& extra_data) {
  if (!IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return;
  auto found = extra_data.find(kWindowIdentityKey);
  const std::string id = found != extra_data.end() && base::Uuid::ParseLowercase(found->second).is_valid() ? found->second : "";
  const auto space = extra_data.find(kWindowSpaceKey);
  const std::string name = !id.empty() && space != extra_data.end() && space->second.size() <= 120 ? space->second : "";
  std::map<std::string, std::string> groups;
  const auto saved_groups = extra_data.find(kWindowSharedGroupsKey);
  if (!id.empty() && saved_groups != extra_data.end() && saved_groups->second.size() <= 65536) {
    const auto parsed = base::JSONReader::ReadDict(saved_groups->second, base::JSON_PARSE_RFC);
    if (parsed && parsed->size() <= 400) for (auto [local, shared] : *parsed) {
      if (local.size() == 32 && std::ranges::all_of(local, [](char c) {return base::IsHexDigit(c);}) &&
          shared.is_string() && shared.GetString().size() == 32 &&
          std::ranges::all_of(shared.GetString(), [](char c) {return base::IsHexDigit(c);}))
        groups.emplace(std::string(local), shared.GetString());
    }
  }
  WindowIdentities().insert_or_assign(browser, WindowIdentityState{browser->GetWeakPtr(), id, name, std::move(groups)});
}

Config::Config() : DefaultWebUIConfig("chrome", kHost) {}

bool Config::IsWebUIEnabled(content::BrowserContext*) {
  return IsEnabled();
}

namespace {

// The text of a recovery dialog, which opens with no parent window. On Linux
// such a dialog has no bubble frame, so its maximum size comes from here: a
// Label's is its unwrapped one-line size, and DialogClientView adds only the
// button row. With a fixed width the text wraps, so the minimum came out
// taller than the maximum, which xdg-shell forbids: GNOME's Mutter answered
// "Invalid min/max size" and disconnected Blanc. No maximum (0 x 0) leaves
// the window just its minimum. The dialog still can't be resized:
// DialogDelegate::CanResize() stays false, so its frame offers no edges.
class RecoveryDialogText final : public views::Label {
  METADATA_HEADER(RecoveryDialogText, views::Label)

 public:
  explicit RecoveryDialogText(std::u16string_view text) : views::Label(text) {
    SetMultiLine(true);
    SetHorizontalAlignment(gfx::ALIGN_LEFT);
    SetBorder(views::CreateEmptyBorder(gfx::Insets(24)));
  }

  gfx::Size GetMaximumSize() const override { return gfx::Size(); }
};

BEGIN_METADATA(RecoveryDialogText)
END_METADATA

}  // namespace

base::OnceClosure ShowBlockerRecovery() {
  auto dialog = std::make_unique<views::DialogDelegate>();
  dialog->SetTitle(u"Blocking is unavailable");
  dialog->SetButtons(static_cast<int>(ui::mojom::DialogButton::kOk) |
                     static_cast<int>(ui::mojom::DialogButton::kCancel));
  dialog->SetButtonLabel(ui::mojom::DialogButton::kOk, u"Quit Blanc");
  dialog->SetButtonLabel(ui::mojom::DialogButton::kCancel, u"Keep open");
  dialog->SetAcceptCallbackWithClose(base::BindRepeating([] {
    // Defer shutdown until this callback returns: closing the owner destroys
    // its dialog closure, so an inline quit could delete this delegate here.
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&chrome::AttemptExit));
    return false;
  }));
  dialog->set_fixed_width(440);
  dialog->SetContentsView(std::make_unique<RecoveryDialogText>(
      u"Requests are blocked to protect your browsing. "
      u"Quit and reopen Blanc to restore blocking."));
  auto* widget = views::DialogDelegate::CreateDialogWidget(
      dialog.get(), gfx::NativeWindow(), gfx::NativeView());
  widget->Show();
  return base::BindOnce([](std::unique_ptr<views::DialogDelegate> owned_dialog,
                           base::WeakPtr<views::Widget> weak) {
    if (weak) weak->CloseNow();
  }, std::move(dialog), widget->GetWeakPtr());
}

base::OnceClosure ShowSessionRecovery() {
  auto dialog = std::make_unique<views::DialogDelegate>();
  dialog->SetTitle(u"Restoring your tabs");
  dialog->SetButtons(static_cast<int>(ui::mojom::DialogButton::kOk));
  dialog->SetButtonLabel(ui::mojom::DialogButton::kOk, u"Quit Blanc");
  dialog->SetAcceptCallbackWithClose(base::BindRepeating([] {
    chrome::AttemptExit();
    return false;
  }));
  dialog->SetShowCloseButton(false);
  dialog->set_esc_should_cancel_dialog_override(false);
  dialog->set_fixed_width(440);
  dialog->SetContentsView(std::make_unique<RecoveryDialogText>(
      u"Blanc is waiting for access to your saved session.\n\n"
      u"If macOS asks for keychain access, allow it to continue. "
      u"Your saved tabs are kept untouched. They will reopen automatically "
      u"when access is ready."));
  auto* widget = views::DialogDelegate::CreateDialogWidget(
      dialog.get(), gfx::NativeWindow(), gfx::NativeView());
  widget->Show();
  return base::BindOnce([](std::unique_ptr<views::DialogDelegate> owned_dialog,
                           base::WeakPtr<views::Widget> weak) {
    if (weak) weak->CloseNow();
  }, std::move(dialog), widget->GetWeakPtr());
}

// The Island's assets are compiled in, so it never depends on a disk folder.
bool IsEnabled() { return true; }
bool IsBetaBuild() { return BUILDFLAG(BLANC_BETA_CHANNEL); }
bool IsPackagedMacBuild() { return BUILDFLAG(BLANC_MAC_PACKAGED); }
bool IsPackagedWindowsBuild() { return BUILDFLAG(BLANC_WIN_PACKAGED); }
bool IsPackagedBuild() { return BUILDFLAG(BLANC_MAC_PACKAGED) || BUILDFLAG(BLANC_WIN_PACKAGED) || BUILDFLAG(BLANC_LINUX_PACKAGED); }

// The typed Island interface. Groups still on the untyped dispatcher refuse to
// bind (BrowserApiFactoryBase); migrated groups bind their handler here.
class BrowserApiHost : public blanc::browser_api::BrowserApiFactoryBase {
 public:
  BrowserApiHost(content::WebContents* contents,
      mojo::PendingReceiver<blanc::browser_api::mojom::BrowserApiFactory> receiver)
      : contents_(contents->GetWeakPtr()), receiver_(this, std::move(receiver)) {}
  void BindNavigation(
      mojo::PendingReceiver<blanc::browser_api::mojom::Navigation> receiver) override {
    navigation_ = std::make_unique<blanc::browser_api::Navigation>(
        base::BindRepeating(&BrowserApiHost::Browser, base::Unretained(this)), std::move(receiver));
  }
  void BindSearch(mojo::PendingReceiver<blanc::browser_api::mojom::Search> receiver,
      mojo::PendingRemote<blanc::browser_api::mojom::SearchClient> client) override {
    search_ = std::make_unique<blanc::browser_api::Search>(
        base::BindRepeating(&BrowserApiHost::Browser, base::Unretained(this)), std::move(receiver),
        std::move(client));
  }
  void BindAppearance(mojo::PendingReceiver<blanc::browser_api::mojom::Appearance> receiver,
      mojo::PendingRemote<blanc::browser_api::mojom::AppearanceClient> client) override {
    if (!contents_) return;
    appearance_ = std::make_unique<blanc::browser_api::Appearance>(
        Profile::FromBrowserContext(contents_->GetBrowserContext()),
        base::BindRepeating(&BrowserApiHost::Browser, base::Unretained(this)), std::move(receiver),
        std::move(client));
  }

 private:
  BrowserWindowInterface* Browser() {
    auto* owner = contents_ ? GetOwner(contents_.get()) : nullptr;
    return owner ? owner->browser.get() : nullptr;
  }
  base::WeakPtr<content::WebContents> contents_;
  mojo::Receiver<blanc::browser_api::mojom::BrowserApiFactory> receiver_;
  std::unique_ptr<blanc::browser_api::Navigation> navigation_;
  std::unique_ptr<blanc::browser_api::Search> search_;
  std::unique_ptr<blanc::browser_api::Appearance> appearance_;
};

UI::~UI() = default;

void UI::BindInterface(
    mojo::PendingReceiver<blanc::browser_api::mojom::BrowserApiFactory> receiver) {
  // Start Page tabs share this controller; only the Island host may act on tabs.
  auto* contents = web_ui()->GetWebContents();
  if (!GetOwner(contents) ||
      contents->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html")) {
    return;
  }
  browser_api_ = std::make_unique<BrowserApiHost>(contents, std::move(receiver));
}

WEB_UI_CONTROLLER_TYPE_IMPL(UI)

UI::UI(content::WebUI* web_ui) : ui::MojoWebUIController(web_ui, /*enable_chrome_send=*/true) {
  // Preview builds may serve a disk folder for development; release and
  // official builds compile that path out and serve only embedded assets.
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
  const base::FilePath root =
      base::CommandLine::ForCurrentProcess()->GetSwitchValuePath(kAssetsSwitch);
#else
  const base::FilePath root;
#endif
  auto* source =
      content::WebUIDataSource::CreateAndAdd(Profile::FromWebUI(web_ui), kHost);
  source->DisableDenyXFrameOptions();
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::TrustedTypes,
      "trusted-types blanc-static-renderer blanc-static-overlay blanc-static-vertical-tabs;");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::FrameSrc, "frame-src 'self';");
  source->SetRequestFilter(
      base::BindRepeating([](const std::string&) { return true; }),
      base::BindRepeating(
          [](base::FilePath root, base::WeakPtr<Profile> profile, const std::string& path,
             content::WebUIDataSource::GotDataCallback callback) {
            if (path.starts_with("theme-background.png?") || path.starts_with("theme-attribution.png?") || path.starts_with("theme-toolbar.png?")) {
              scoped_refptr<base::RefCountedMemory> bytes;
              auto* service = profile && !profile->IsOffTheRecord() ?
                  ThemeServiceFactory::GetForProfile(profile.get()) : nullptr;
              const auto query = path.substr(path.find('?') + 1);
              if (service && service->UsingExtensionTheme() && query == service->GetThemeID()) {
                const int resource = path.starts_with("theme-background") ? IDR_THEME_NTP_BACKGROUND : path.starts_with("theme-toolbar") ? IDR_THEME_TOOLBAR : IDR_THEME_NTP_ATTRIBUTION;
                const auto& provider = ThemeService::GetThemeProviderForProfile(profile.get());
                if (provider.HasCustomImage(resource)) bytes = provider.GetRawData(resource, ui::k100Percent);
                if (bytes && bytes->size() > 8 * 1024 * 1024) bytes.reset();
              }
              std::move(callback).Run(bytes);
              return;
            }
            // Synchronous bootstrap before the first paint, including pages
            // opened as tabs. Only canonical IDs can enter the script.
            if (path == "ui-language.js") {
              const auto& pin = LaunchUiLanguage();
              const auto theme = blanc::GetVisualTheme(
                  profile ? profile->GetOriginalProfile()->GetPrefs() : nullptr);
              std::string script = "window.__blancUiLanguage=" +
                  (pin ? "\"" + *pin + "\"" : std::string("null")) + ";\n" +
                  "document.documentElement.dataset.visualTheme='" +
                  std::string(blanc::VisualThemeId(theme)) + "';\n";
#if BUILDFLAG(BLANC_RELEASE_CHANNEL)
              script += "document.documentElement.dataset.defaultKickturn='carve';\n";
#endif
              std::move(callback).Run(base::MakeRefCounted<base::RefCountedString>(script));
              return;
            }
            // A change to theme or zoom requests a fresh stylesheet.
            if (path == "pages/pages.css" || path.starts_with("pages/pages.css?restyle=")) {
              const bool neutral = profile &&
                  blanc::GetVisualTheme(profile->GetOriginalProfile()->GetPrefs()) == blanc::VisualTheme::kMonochrome;
              const double zoom = profile ? BlancPagesZoom(*profile->GetOriginalProfile()->GetPrefs()) : 1.0;
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
              if (!root.empty()) {
                base::ThreadPool::PostTaskAndReplyWithResult(
                    FROM_HERE, {base::MayBlock()},
                    base::BindOnce([](base::FilePath root, bool neutral, double zoom) {
                      return SurfaceStylesheet(ReadAsset(root, "pages/pages.css"),
                          ReadAsset(root, "pages/onboarding.css"), neutral, zoom);
                    }, root, neutral, zoom), std::move(callback));
                return;
              }
#endif
              std::move(callback).Run(SurfaceStylesheet(blanc::island_resources::Find("pages/pages.css"),
                  blanc::island_resources::Find("pages/onboarding.css"), neutral, zoom));
              return;
            }
            if (path == "pages/mahjong-state.js") {
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
              if (!root.empty()) {
                base::ThreadPool::PostTaskAndReplyWithResult(
                    FROM_HERE, {base::MayBlock()},
                    base::BindOnce([](base::FilePath root) {
                      return MahjongStateScript(ReadAsset(root, "pages/mahjong-state.js"));
                    }, root), std::move(callback));
                return;
              }
#endif
              std::move(callback).Run(MahjongStateScript(blanc::island_resources::Find("pages/mahjong-state.js")));
              return;
            }
            if (path == "pages/mahjong.html" || path.starts_with("pages/mahjong.html?")) {
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
              if (!root.empty()) {
                base::ThreadPool::PostTaskAndReplyWithResult(
                    FROM_HERE, {base::MayBlock()},
                    base::BindOnce([](base::FilePath root) {
                      return MahjongPage(ReadAsset(root, "pages/mahjong.html"), ReadAsset(root, "pages/mahjong-icons.svg"));
                    }, root), std::move(callback));
                return;
              }
#endif
              std::move(callback).Run(MahjongPage(blanc::island_resources::Find("pages/mahjong.html"),
                                                  blanc::island_resources::Find("pages/mahjong-icons.svg")));
              return;
            }
            // Only the exact private and tour Start Page queries and the
            // floating pill's surface query alias their shared static assets;
            // arbitrary queries never become filesystem paths. Mahjong's own
            // query (private, game id, shared deal) always serves its one page.
            const std::string asset_path =
                path == "pages/newtab.html?private=1" || path == "pages/newtab.html?tour=1" ||
                path == "pages/newtab.html?preview=1" ? "pages/newtab.html"
                : path == "pages/history.html?view=archived" ? "pages/history.html"
                : path.starts_with("pages/mahjong.html?") ? "pages/mahjong.html"
                : path.starts_with("pages/paint.html?") ? "pages/paint.html"
                : path == "index.html?surface=float" || path == "index.html?surface=glance" ? "index.html" : path;
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
            // Build outputs such as the compiled bindings exist only embedded.
            if (!root.empty() && !blanc::island_resources::IsGenerated(asset_path)) {
              base::ThreadPool::PostTaskAndReplyWithResult(
                  FROM_HERE, {base::MayBlock()},
                  base::BindOnce(&ReadAsset, root, asset_path), std::move(callback));
              return;
            }
#endif
            std::move(callback).Run(IsAsset(asset_path)
                ? blanc::island_resources::Find(asset_path) : nullptr);
          },
          root, Profile::FromWebUI(web_ui)->GetWeakPtr()));
  web_ui->AddMessageHandler(std::make_unique<Handler>());
  web_ui->AddMessageHandler(std::make_unique<NewTabHandler>());
  web_ui->AddMessageHandler(std::make_unique<FavoritesHandler>());
}

ToolbarButtonProvider* ToolbarProvider(BrowserWindowInterface* browser,
                                      ToolbarButtonProvider* delegate) {
  if (!delegate || !IsIslandWindow(browser)) return delegate;
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  auto* view = parent ? static_cast<views::WebView*>(
      IslandViewIn(parent)) : nullptr;
  auto* owner = view ? GetOwner(view->GetWebContents()) : nullptr;
  if (!owner) return delegate;
  if (!owner->toolbar_provider)
    owner->toolbar_provider = std::make_unique<IslandToolbarProvider>(
        delegate, view, parent->toolbar(),
        base::BindRepeating([](Owner* owner) { return owner->downloads_anchor.view(); },
                            base::Unretained(owner)));
  return owner->toolbar_provider.get();
}

namespace {

// Chromium 160 runs every browser command through the window's ActionItem,
// so Blanc puts its handler in front of the action's own callback. A handler
// that returns false leaves the command to Chromium.
using BlancActionHandler = bool (*)(BrowserWindowInterface*);

void InterceptAction(BrowserWindowInterface* browser, actions::ActionId id,
                     BlancActionHandler handler) {
  auto* browser_actions = BrowserActions::From(browser);
  if (!browser_actions || !browser_actions->root_action_item()) return;
  actions::ActionItem* item = actions::ActionManager::Get().FindAction(
      id, browser_actions->root_action_item());
  if (!item) return;
  item->SetInvokeActionCallback(base::BindRepeating(
      [](BrowserWindowInterface* browser, BlancActionHandler handler,
         const actions::ActionItem::InvokeActionCallback& chromium,
         actions::ActionItem* item, actions::ActionInvocationContext context) {
        if (handler(browser)) return;
        if (chromium) chromium.Run(item, std::move(context));
      },
      browser, handler, item->GetInvokeActionCallback()));
}

void InterceptBrowserActions(BrowserWindowInterface* browser) {
  // Blanc (owner, 2026-11-02): Cmd+Shift+N opens a private tab in this
  // window, as shipping's does, instead of an incognito window; an unused
  // private Start Page in the window is used first (#1505).
  InterceptAction(browser, kActionNewIncognitoWindow,
                  [](BrowserWindowInterface* browser) {
                    if (!IsIslandWindow(browser) ||
                        browser->GetProfile()->IsOffTheRecord()) {
                      return false;
                    }
                    if (!ReuseNewTab(browser, /*is_private=*/true)) {
                      NewPrivateTab(browser, GURL());
                    }
                    return true;
                  });
  // S1.5, S1.7: these open the Island's utility sheet, never a tab; About
  // opens in the Settings sheet, as Settings does.
  InterceptAction(browser, kActionShowBookmarkManager,
                  [](BrowserWindowInterface* browser) {
                    return OpenUtilitySheet(browser, "bookmarks");
                  });
  InterceptAction(browser, kActionShowHistory,
                  [](BrowserWindowInterface* browser) {
                    return OpenUtilitySheet(browser, "history");
                  });
  InterceptAction(browser, kActionShowDownloadsPage,
                  [](BrowserWindowInterface* browser) {
                    return OpenUtilitySheet(browser, "downloads");
                  });
  InterceptAction(browser, kActionOptions,
                  [](BrowserWindowInterface* browser) {
                    return OpenUtilitySheet(browser, "settings");
                  });
  InterceptAction(browser, kActionAbout,
                  [](BrowserWindowInterface* browser) {
                    return OpenUtilitySheet(browser, "about");
                  });
}

}  // namespace

std::unique_ptr<views::WebView> CreateIsland(
    BrowserWindowInterface* browser) {
#if BUILDFLAG(IS_LINUX)
  blanc::InstallTabSwitchWatcher();
#endif
#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
  blanc::WatchShortcutKeys(base::BindRepeating(&RunBlancShortcut));
#endif
  blanc::browser_api::EnsureBlancDefaultSearch(browser->GetProfile()->GetOriginalProfile());
  blanc::MigrateVisualTheme(browser->GetProfile()->GetOriginalProfile()->GetPrefs());
  // Start persisted desktop Sync with the first eligible window, even if
  // Settings is never opened. ForProfile is idempotent and rejects OTR,
  // guest and secondary profiles; never substitute GetOriginalProfile().
  blanc::DesktopSyncService::ForProfile(browser->GetProfile());
  // The recovery code Sync copies goes to the test board too, never to the
  // pasteboard of the Mac a test runs on.
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (UsesTestClipboard())
    blanc::DesktopSyncService::SetRecoveryCodeSinkForTesting(base::BindRepeating(
        [](const std::u16string& code) { TestClipboard() = code; }));
#endif
  LaunchUiLanguage();  // Frozen with the first window.
  InterceptBrowserActions(browser);
  auto view = std::make_unique<IslandView>(browser->GetProfile());
  view->SetID(kIslandViewId);
  auto owner = std::make_unique<Owner>(browser);
  owner->view = view.get();
  view->GetWebContents(GURL("chrome://blanc-prototype/host.html"))
      ->SetUserData(kOwnerKey, std::move(owner));
  view->GetWebContents()->SetDelegate(GetIslandDelegate());
  view->GetWebContents()->SetPageBaseBackgroundColor(SK_ColorTRANSPARENT);
  view->LoadInitialURL(GURL("chrome://blanc-prototype/host.html"));
  return view;
}

namespace {
// A private tab sits in an ordinary window (D1), whose native palette follows
// the system. The Island turns private around it, so in light mode a native
// view there drew dark ink on the dark Island. Null without a private tab in
// front.
const ui::ColorProvider* PrivateTabColors(const views::Widget* widget,
                                          Profile* profile) {
  const views::Widget* window = widget->parent() ? widget->parent() : widget;
  auto* browser_view =
      BrowserView::GetBrowserViewForNativeWindow(window->GetNativeWindow());
  if (!browser_view || !blanc::private_tabs::IsPrivateTab(
                           browser_view->browser()->GetTabStripModel()->GetActiveWebContents()))
    return nullptr;
  ui::ColorProviderKey key =
      widget->GetNativeTheme()->GetColorProviderKey(nullptr);
  if (key.forced_colors != ui::ColorProviderKey::ForcedColors::kNone)
    return nullptr;
  // The Island keeps this palette in increased contrast, under an installed
  // theme and under a Linux system theme. Grayscale is Blanc's private source
  // (blanc_color_mixer.cc).
  key.contrast_mode = ui::ColorProviderKey::ContrastMode::kNormal;
  key.color_mode = ui::ColorProviderKey::ColorMode::kDark;
  key.user_color_source = ui::ColorProviderKey::UserColorSource::kGrayscale;
  key.system_theme = ui::SystemTheme::kDefault;
  key.custom_theme = nullptr;
  key.user_color = std::nullopt;
  key.scheme_variant = std::nullopt;
  key.app_controller = blanc::GetColorSupplier(
      blanc::GetVisualTheme(profile->GetOriginalProfile()->GetPrefs()));
  return ui::ColorProviderManager::Get().GetColorProviderFor(key);
}
}  // namespace

const ui::ColorProvider* IslandSystemThemeColors(const views::Widget* widget,
                                                 Profile* profile) {
  if (widget && profile) {
    if (const auto* colors = PrivateTabColors(widget, profile)) return colors;
  }
#if BUILDFLAG(IS_LINUX)
  if (!widget || !profile) return nullptr;
  Profile* original = profile->GetOriginalProfile();
  const ThemeService* themes = ThemeServiceFactory::GetForProfile(original);
  // The same cases in which ThemeService installs Blanc's palette (patch
  // 0135), except that a GTK or Qt system theme is in use.
  if (!themes || !themes->UsingSystemTheme() ||
      !themes->IsSystemThemeDistinctFromDefaultTheme() ||
      themes->UsingPolicyTheme() || themes->UsingDeviceTheme() ||
      !themes->GetIsBaseline() || themes->GetIsGrayscale() ||
      profile->IsEnterpriseIsolatedModeProfile())
    return nullptr;
  // The system's light or dark mode and accessibility settings, then Blanc's
  // Light or Dark choice, as ThemeService::GetColorProviderKey applies it.
  ui::ColorProviderKey key =
      widget->GetNativeTheme()->GetColorProviderKey(nullptr);
  const ThemeService::BrowserColorScheme scheme =
      themes->GetBrowserColorScheme();
  if (scheme != ThemeService::BrowserColorScheme::kSystem) {
    key.color_mode = scheme == ThemeService::BrowserColorScheme::kLight
                         ? ui::ColorProviderKey::ColorMode::kLight
                         : ui::ColorProviderKey::ColorMode::kDark;
  }
  if (key.contrast_mode != ui::ColorProviderKey::ContrastMode::kNormal ||
      key.forced_colors != ui::ColorProviderKey::ForcedColors::kNone)
    return nullptr;
  key.system_theme = ui::SystemTheme::kDefault;
  key.custom_theme = nullptr;
  key.user_color = std::nullopt;
  key.user_color_source = ui::ColorProviderKey::UserColorSource::kBaseline;
  key.scheme_variant = std::nullopt;
  key.app_controller =
      blanc::GetColorSupplier(blanc::GetVisualTheme(original->GetPrefs()));
  if (profile->IsOffTheRecord()) {
    // As ThemeService::GetIncognitoOrIsolatedColorProviderKey does: Blanc's
    // private palette follows the grayscale source.
    key.color_mode = ui::ColorProviderKey::ColorMode::kDark;
    key.user_color_source = ui::ColorProviderKey::UserColorSource::kGrayscale;
  }
  return ui::ColorProviderManager::Get().GetColorProviderFor(key);
#else
  return nullptr;
#endif
}

bool OpenExtensions(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser)) return false;
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  auto* view = parent ? static_cast<views::WebView*>(IslandViewIn(parent)) : nullptr;
  if (!view) return false;
  auto* contents = view->GetWebContents();
  if (contents->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
      !contents->GetPrimaryMainFrame()->IsRenderFrameLive()) return false;
  ActivateIslandWindow(GetOwner(contents));
  view->RequestFocus();
  contents->Focus();
  contents->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.extensions()", base::NullCallback());
  return true;
}

// Chromium refuses chrome.action.openPopup in a window whose toolbar isn't
// visible, and the Island hides Chromium's toolbar. Its extensions container
// lives on in the Island (LayoutIsland), so an Island window takes the
// popup, except while a page is fullscreen and the Island is gone.
bool CanOpenExtensionPopup(BrowserWindowInterface* browser) {
  return IsIslandWindow(browser) && !IsPageFullscreen(browser);
}

// Shipping's Dock close (window-state-persistence.js windowCloseSessionEffect,
// dock-reopen.js): on macOS the red button on the primary window takes the
// window away but keeps its tabs running, in the saved session and in Sync;
// clicking the Dock icon brings it back as it was. Other windows close as
// usual. BrowserView asks only for a person's close of a window with tabs,
// never while quitting or force-closing.
bool HoldWindowOnClose(BrowserWindowInterface* browser) {
#if BUILDFLAG(IS_MAC)
  if (!IsIslandWindow(browser) || IsMiniWindow(browser) || IsHoldWindow(browser)) return false;
  for (auto* owner : Owner::Live()) {
    if (owner->browser.get() != browser || !owner->primary) continue;
    auto* view = BrowserView::GetBrowserViewForBrowser(browser);
    if (!view || !view->GetWidget()) return false;
    view->GetWidget()->Hide();
    Owner::CancelInstallIfLastWindow(browser);
    return true;
  }
#endif
  return false;
}

// The Dock icon clicked with no window showing brings the held primary
// window back (shipping's app 'activate'). False leaves Chromium's reopen.
bool ReopenHeldWindow() {
#if BUILDFLAG(IS_MAC)
  for (auto* owner : Owner::Live()) {
    if (!owner->primary || owner->browser->IsDeleteScheduled()) continue;
    auto* view = BrowserView::GetBrowserViewForBrowser(owner->browser.get());
    auto* widget = view ? view->GetWidget() : nullptr;
    if (!widget || widget->IsVisible() || widget->IsMinimized()) continue;
    owner->browser->GetWindow()->Show();
    return true;
  }
#endif
  return false;
}

#if BUILDFLAG(IS_MAC)
namespace {
// The Island window a menu action means: the one last in front, while it shows.
BrowserWindowInterface* DockFrontWindow() {
  auto* browser = GetLastActiveBrowserWindowInterfaceWithAnyProfile();
  if (!browser || !IsIslandWindow(browser) || browser->IsDeleteScheduled()) return nullptr;
  auto* view = BrowserView::GetBrowserViewForBrowser(browser);
  auto* widget = view ? view->GetWidget() : nullptr;
  // The held window (after the red button) is not in front: ReopenHeldWindow
  // brings it back.
  return widget && (widget->IsVisible() || widget->IsMinimized()) ? browser : nullptr;
}
}  // namespace
#endif

void FocusDockActiveWindow() {
#if BUILDFLAG(IS_MAC)
  if (auto* browser = DockFrontWindow()) {
    auto* window = browser->GetWindow();
    if (window->IsMinimized()) window->Restore();
    window->Show();
    window->Activate();
    return;
  }
  ReopenHeldWindow();
#endif
}

void ShowShortcutsFromMenu() {
#if BUILDFLAG(IS_MAC)
  FocusDockActiveWindow();
  if (auto* browser = DockFrontWindow()) {
    RunBlancShortcut(browser->GetWindow()->GetNativeWindow(), "show-shortcuts", /*repeat=*/false);
  }
#endif
}

void CheckForUpdatesFromMenu() {
#if BUILDFLAG(IS_MAC)
  // Blanc and Blanc Beta: Sparkle checks and shows its own window. No updater
  // (a preview build): About, which carries the version.
#if BUILDFLAG(BLANC_MAC_PACKAGED)
  if (blanc::beta::GetUpdaterState().available && blanc::beta::CheckForUpdates()) return;
#endif
  if (auto* browser = GetLastActiveBrowserWindowInterfaceWithAnyProfile()) chrome::ShowAboutChrome(browser);
#endif
}

#if BUILDFLAG(IS_MAC)
void RestoreExtensionPopupFocus(base::WeakPtr<Owner> owner,
                                base::WeakPtr<content::WebContents> tab) {
  if (!owner || !tab || owner->extension_popup || owner->height > owner->strip_height ||
      !owner->view || !owner->view->GetWidget() || owner->browser->IsDeleteScheduled() ||
      owner->browser->GetTabStripModel()->GetActiveWebContents() != tab.get())
    return;
  auto* browser = owner->browser->GetWindow();
  if (browser && !browser->IsActive())
    blanc::RestoreKeyAfterExtensionPopup(browser->GetNativeWindow(),
                                         owner->view->GetWidget()->GetNativeWindow());
}
#endif

// The popup anchors on the Island's Extensions button, which Auto-hide
// takes away with the strip: hold the Island down while a popup is open,
// as HoldIslandForTest does, then let the usual check hide it.
void ExtensionPopupChanged(BrowserWindowInterface* browser, bool open) {
  if (!IsIslandWindow(browser)) return;
  for (auto* owner : Owner::Live()) {
    if (owner->browser.get() != browser || owner->extension_popup == open) continue;
    owner->extension_popup = open;
#if BUILDFLAG(IS_MAC)
    // Let the popup finish tearing down before checking where AppKit put
    // the key window. This also applies when Auto-hide is off.
    if (!open && owner->extension_popup_return_tab) {
      base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
          FROM_HERE, base::BindOnce(&RestoreExtensionPopupFocus, owner->GetWeakPtr(),
                                    std::move(owner->extension_popup_return_tab)));
    }
#endif
    if (!AutoHideApplies(owner)) continue;
    if (open) RevealIsland(owner);
    else if (owner->autohide_revealed) ScheduleAutoHideCheck(owner);
    Relayout(owner);
    NotifyAutoHide(owner);
  }
}

#include "blanc/browser/ui/permission_prompt.inc"

bool OpenUtilitySheet(BrowserWindowInterface* browser, std::string_view page, std::string_view section) {
  // The Start Page's Patron invitation opens Settings at its checkout row.
  // About and the Patron invitation open Settings at its About section.
  const bool patron = page == "patron" || page == "about";
  // Favorites left the sheet for a tab of its own (F63).
  if (page == "bookmarks") return IsIslandWindow(browser) && OpenFavoritesTab(browser);
  if (page != "history" && page != "downloads" && page != "bookmarks" && page != "settings" && page != "tab-import" && !patron) return false;
  // A private window keeps Chromium's pages; the sheet shows regular data.
  // Settings, like Chromium's, is the regular profile's in either window.
  if (!IsIslandWindow(browser) || (page != "settings" && browser->GetProfile()->IsOffTheRecord())) return false;
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  auto* view = parent ? static_cast<views::WebView*>(IslandViewIn(parent)) : nullptr;
  if (!view) return false;
  auto* contents = view->GetWebContents();
  if (contents->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
      !contents->GetPrimaryMainFrame()->IsRenderFrameLive()) return false;
  std::string args;
  if (patron) {
    args = "'settings','help'";
  } else {
    // JSON quotes the page and section as script string literals.
    args = base::WriteJson(base::Value(std::string(page))).value_or("''");
    if (!section.empty()) args += "," + base::WriteJson(base::Value(std::string(section))).value_or("''");
  }
  // host.js defines BlancPrototypeHost only at the end of its first run, after
  // host.html commits. A request before that (a utility page opened or
  // restored at launch) waits in blancPendingSheet for host.js to open,
  // instead of vanishing with the tab UtilityPageGate closes.
  const std::string call = "window.BlancPrototypeHost ? window.BlancPrototypeHost.openSheet(" + args +
                           ") : (window.blancPendingSheet = [" + args + "])";
  contents->GetPrimaryMainFrame()->ExecuteJavaScript(base::UTF8ToUTF16(call), base::NullCallback());
  return true;
}


bool ToggleFavoriteFromIsland(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser)) return false;
  // Same rules as the Island heart: committed http(s) page, loaded model,
  // never a private window. Anything else is a no-op, as in Electron, rather
  // than Chromium's bubble, which has no toolbar to anchor to here.
  if (!CanEditFavorites(browser->GetProfile())) return true;
  auto* active = browser->GetTabStripModel()->GetActiveWebContents();
  auto* model = LoadedBookmarkModel(browser->GetProfile());
  if (!active || !model) return true;
  if (active->GetController().GetPendingEntry() ||
      active->GetVisibleURL() != active->GetLastCommittedURL()) return true;
  const GURL& url = active->GetPrimaryMainFrame()->GetLastCommittedURL();
  if (!IsFavoritable(url)) return true;
  const auto result = ToggleFavorite(model, url, active->GetTitle());
  // Repaint the heart now instead of on the next 300ms snapshot poll.
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  auto* view = parent ? static_cast<views::WebView*>(IslandViewIn(parent)) : nullptr;
  auto* contents = view ? view->GetWebContents() : nullptr;
  if (contents && contents->GetLastCommittedURL() == GURL("chrome://blanc-prototype/host.html") &&
      contents->GetPrimaryMainFrame()->IsRenderFrameLive()) {
    contents->GetPrimaryMainFrame()->ExecuteJavaScript(
        result ? u"window.BlancPrototypeHost?.refresh()"
               : u"window.BlancPrototypeHost?.notice('Unable to change this Favorite safely. It may have multiple or managed bookmarks; open Favorites to manage them.')",
        base::NullCallback());
  }
  return true;
}

bool OpenFindIsland(BrowserWindowInterface* browser, int direction) {
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  auto* view = parent ? static_cast<views::WebView*>(IslandViewIn(parent)) : nullptr;
  if (!view) return false;
  auto* host = view->GetWebContents();
  if (host->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
      !host->GetPrimaryMainFrame()->IsRenderFrameLive()) return false;
  host->GetPrimaryMainFrame()->ExecuteJavaScript(
      direction == 0 ? u"window.BlancPrototypeHost?.api.openFindBar()"
      : direction > 0 ? u"window.BlancPrototypeHost?.findStep(true)"
                      : u"window.BlancPrototypeHost?.findStep(false)", base::NullCallback());
  return true;
}

bool ToggleTabLayout(BrowserWindowInterface* browser) {
  if (!IsIslandWindow(browser)) return false;
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  auto* view = parent ? static_cast<views::WebView*>(IslandViewIn(parent)) : nullptr;
  if (!view) return false;
  auto* contents = view->GetWebContents();
  if (contents->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
      !contents->GetPrimaryMainFrame()->IsRenderFrameLive()) return false;
  contents->GetPrimaryMainFrame()->ExecuteJavaScript(
      u"window.BlancPrototypeHost?.toggleTabLayout()", base::NullCallback());
  return true;
}

bool OpenIsland(BrowserWindowInterface* browser, bool new_tab,
                const std::string& initial_text) {
  auto* parent = BrowserView::GetBrowserViewForBrowser(browser);
  if (!parent) return false;
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  if (!view) return false;
  auto* contents = view->GetWebContents();
  if (contents->GetLastCommittedURL() !=
          GURL("chrome://blanc-prototype/host.html") ||
      !contents->GetPrimaryMainFrame()->IsRenderFrameLive()) {
    return false;
  }
  if (IsPageFullscreen(browser)) {
    if (auto* active = browser->GetTabStripModel()->GetActiveWebContents())
      active->ExitFullscreen(true);
    view->SetVisible(true);
  }
  ActivateIslandWindow(GetOwner(contents));
  view->RequestFocus();
  contents->Focus();
  contents->GetPrimaryMainFrame()->ExecuteJavaScript(
      !initial_text.empty()
          ? base::UTF8ToUTF16("window.BlancPrototypeHost?.open(true, " +
                             base::GetQuotedJSONString(initial_text) + ")")
          : new_tab ? u"window.BlancPrototypeHost?.open(true)"
                    : u"window.BlancPrototypeHost?.open()",
      base::NullCallback());
  return true;
}

bool IsIslandWindow(const BrowserWindowInterface* browser) {
  return IsEnabled() && browser &&
      browser->GetType() == BrowserWindowInterface::Type::TYPE_NORMAL;
}

BrowserWindowInterface* SettingsWindow(content::WebContents* contents) {
  if (auto* owner = SettingsSheetOwner(contents)) return owner->browser.get();
  return GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(contents);
}
bool OpenFromSettings(content::WebContents* contents, const GURL& url) {
  if (auto* owner = SettingsSheetOwner(contents)) {
    OpenFromSettingsSheet(owner, url);
    return true;
  }
  auto* browser = SettingsWindow(contents);
  return browser && chrome::AddAndReturnTabAt(browser, url, -1, true);
}

bool IsHoldWindow(BrowserWindowInterface* browser) {
  if (!browser || browser->GetType() != BrowserWindowInterface::Type::TYPE_POPUP) return false;
  auto* hold = SpaceHold::Get(browser->GetProfile());
  return hold && hold->IsWindow(browser);
}

// W2 A2: on Windows and Linux, closing the last ordinary window quits Blanc,
// as shipping does there and Cmd+Q does on the Mac. Held Space pages and
// Recently closed live in a hidden window per profile, and mini windows don't
// count (shipping's rule), so neither may keep the browser running alone.
// Other windows (a page's popup, DevTools) keep it running as in Chromium.
bool ShouldCloseHolds(const std::vector<BrowserKind>& remaining) {
  return std::ranges::none_of(remaining, [](BrowserKind kind) { return kind == BrowserKind::kOrdinary; });
}

void CloseHoldsIfNoOrdinaryWindow() {
#if !BUILDFLAG(IS_MAC)
  std::vector<BrowserKind> kinds;
  std::vector<base::WeakPtr<BrowserWindowInterface>> closing;
  GlobalBrowserCollection::GetInstance()->ForEach([&](BrowserWindowInterface* browser) {
    if (browser->IsDeleteScheduled()) return true;
    const BrowserKind kind = IsHoldWindow(browser) ? BrowserKind::kHold
                           : IsMiniWindow(browser) ? BrowserKind::kMini
                           : IsIslandWindow(browser) ? BrowserKind::kOrdinary
                                                     : BrowserKind::kOther;
    kinds.push_back(kind);
    if (kind == BrowserKind::kHold || kind == BrowserKind::kMini) closing.push_back(browser->GetWeakPtr());
    return true;
  });
  if (!ShouldCloseHolds(kinds)) return;
  for (auto& browser : closing)
    if (browser) browser->GetWindow()->Close();
#endif
}

void AddProtectedMediaObserver(page_load_metrics::PageLoadTracker* tracker) {
  if (IsEnabled()) tracker->AddObserver(std::make_unique<ProtectedMediaObserver>());
}

content::WebContents* NewPrivateTab(BrowserWindowInterface* browser, const GURL& url) {
  if (!IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return nullptr;
  // Chromium's navigator makes the tab: asked for with the window profile's
  // private profile, it creates the contents there (blanc/private).
  NavigateParams params(browser->GetProfile()->GetPrimaryOTRProfile(/*create_if_needed=*/true),
                        url.is_empty() ? GURL("chrome://newtab/") : url, ui::PAGE_TRANSITION_TYPED);
  params.browser = browser;
  params.disposition = WindowOpenDisposition::kNewForegroundTab;
  params.tabstrip_add_types = AddTabTypes::ADD_ACTIVE;
  Navigate(&params);
  return params.navigated_or_inserted_contents;
}

// #1505, as shipping's openOrReuseNewTab: a New Tab command switches to an
// unused Start Page of the asked-for kind in this window (which is also its
// Space) instead of stacking another. Unused is the plain Start Page with no
// history and nothing on its way elsewhere; pinned, grouped, split, Glance
// and restricted tabs never count, and a discarded (quiet) one does. The most
// recently active wins. Off when blanc.tabs.reuse_new_tab is false.
content::WebContents* ReuseNewTab(BrowserWindowInterface* browser, bool is_private, bool open_island) {
  if (!IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord() ||
      !browser->GetProfile()->GetPrefs()->GetBoolean(kReuseNewTabPref)) return nullptr;
  const GURL start(is_private ? "chrome://blanc-prototype/pages/newtab.html?private=1"
                              : "chrome://blanc-prototype/pages/newtab.html");
  const GURL entry("chrome://newtab/");
  int glance = -1, overlay_glance = -1;
  for (auto* owner : Owner::Live()) {
    if (owner->browser == browser) { glance = owner->glance_reference; overlay_glance = owner->overlay_glance; }
  }
  auto* model = browser->GetTabStripModel();
  int best = TabStripModel::kNoTab;
  for (int i = 0; i < model->count(); ++i) {
    auto* tab = model->GetWebContentsAt(i);
    const int id = sessions::SessionTabHelper::IdForTab(tab).id();
    const auto committed = tab->GetLastCommittedURL();
    if (blanc::private_tabs::IsPrivateTab(tab) != is_private) continue;
    // A Start Page commits as chrome://newtab/ or as its page's own address;
    // one still loading has only the visible chrome://newtab/.
    if (committed != start && committed != entry &&
        !(committed.is_empty() && tab->GetVisibleURL() == entry)) continue;
    if (TabPinned(model, i) || model->GetTabGroupForTab(i) || model->GetSplitForTab(i) ||
        id == glance || id == overlay_glance || HasInheritedDocumentPolicy(tab)) continue;
    auto& controller = tab->GetController();
    const auto* pending = controller.GetPendingEntry();
    if (controller.GetEntryCount() > 1 ||
        (pending && pending->GetURL() != entry && pending->GetURL() != start)) continue;
    if (i == model->active_index()) { best = i; break; }
    if (best == TabStripModel::kNoTab ||
        tab->GetLastActiveTimeTicks() >= model->GetWebContentsAt(best)->GetLastActiveTimeTicks()) best = i;
  }
  if (best == TabStripModel::kNoTab) return nullptr;
  auto* tab = model->GetWebContentsAt(best);
  if (best != model->active_index()) model->ActivateTabAt(best);
  if (open_island) OpenIsland(browser, true);
  return tab;
}

// F59, Ctrl+Tab by most recent use. The host runs shipping's tab-switcher.js;
// this hands it each Tab press and, through the key watcher, the Control
// release, Esc, Ctrl+W and anything that cancels. False leaves Chromium's
// positional step: the setting on "list", another key (Ctrl+PageDown, the ⌘
// shortcuts), a menu click, or a window without the Island.
bool TabSwitchCommand(BrowserWindowInterface* browser, int direction) {
#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
  if (!IsIslandWindow(browser) ||
      browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetString(kTabSwitchOrderPref) != "recent" ||
      blanc::CurrentTabSwitchKey() != blanc::TabSwitchKey::kCtrlTab) {
    return false;
  }
  content::WebContents* host = nullptr;
  for (auto* owner : Owner::Live())
    if (owner->browser == browser && owner->view) host = owner->view->GetWebContents();
  if (!host || host->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
      !host->GetPrimaryMainFrame()->IsRenderFrameLive()) {
    return false;
  }
#if BUILDFLAG(IS_LINUX)
  if (!blanc::PrepareTabSwitchStep()) return true;
#endif
  host->GetPrimaryMainFrame()->ExecuteJavaScript(
      direction > 0 ? u"window.BlancPrototypeHost?.tabSwitch('step', 1)"
                    : u"window.BlancPrototypeHost?.tabSwitch('step', -1)",
      base::NullCallback());
  blanc::WatchTabSwitchKeys(base::BindRepeating(
      [](base::WeakPtr<content::WebContents> host, const std::string& action) {
        if (!host || !host->GetPrimaryMainFrame()->IsRenderFrameLive()) return;
        // |action| is one of the watcher's four fixed words.
        host->GetPrimaryMainFrame()->ExecuteJavaScript(
            u"window.BlancPrototypeHost?.tabSwitch('" + base::ASCIIToUTF16(action) + u"')",
            base::NullCallback());
      },
      host->GetWeakPtr()));
  return true;
#else
  return false;
#endif
}

bool MakePrivateWindow(BrowserWindowInterface* browser) {
  if (!browser || !IsIslandWindow(browser) || browser->GetProfile()->IsOffTheRecord()) return false;
  auto* model = browser->GetTabStripModel();
  std::vector<content::WebContents*> starting;
  for (int i = 0; i < model->count(); ++i) starting.push_back(model->GetWebContentsAt(i));
  if (!NewPrivateTab(browser, GURL())) return false;
  // The window's starting Start Page goes, leaving nothing in Recently closed.
  for (auto* contents : starting) {
    const int index = model->GetIndexOfWebContents(contents);
    if (index != TabStripModel::kNoTab) model->CloseWebContentsAt(index, TabCloseTypes::CLOSE_NONE);
  }
  return true;
}

bool HasIsland(views::View* parent) {
  if (!parent || !IslandViewIn(parent)) return false;
  return !IsPageFullscreen(static_cast<BrowserView*>(parent)->browser());
}

int BaseHeaderHeight(views::View* parent) {
  if (!HasIsland(parent)) return 68;
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  auto* owner = GetOwner(view->GetWebContents());
  const int strip = owner ? owner->strip_height : 68;
  auto* model = static_cast<BrowserView*>(parent)->browser()->GetTabStripModel();
  return model->active_index() >= 0 && model->GetSplitForTab(model->active_index()) &&
      !model->GetActiveWebContents()->GetUserData(kPersistentSplitKey) ? strip + 30 : strip;
}

// Where the page starts: below the Island, or (auto-hide) under it.
int HeaderHeight(views::View* parent) {
  const int base = BaseHeaderHeight(parent);
  auto* view = HasIsland(parent) ? static_cast<views::WebView*>(IslandViewIn(parent)) : nullptr;
  auto* owner = view ? GetOwner(view->GetWebContents()) : nullptr;
  return owner ? AutoHidePageTop(owner, base) : base;
}

int RailWidth(views::View* parent) {
  if (!HasIsland(parent)) return 0;
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  auto* owner = GetOwner(view->GetWebContents());
  return owner && owner->vertical ? std::min(owner->rail_width, std::max(0, parent->width() - 392)) : 0;
}

#if BUILDFLAG(IS_MAC)
namespace {
bool UsesIslandWindow();

// Retain the already validated Start Page layers with their document, so
// switching tabs restores the right crop and navigating drops it. A plain
// fill needs only the solid view that already backs the window buttons.
constexpr char kGlassBandSpecKey[] = "blanc.glass.band";
struct GlassBandSpec : base::SupportsUserData::Data {
  explicit GlassBandSpec(const std::string& json) : json(json) {}
  std::string json;
};
}  // namespace
#endif

void IslandBackdrop(content::WebContents* tab, const base::DictValue* spec, int* band, int* rail) {
  *band = *rail = 0;
  if (!tab) return;
  auto* browser = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(tab);
  auto* parent = browser ? BrowserView::GetBrowserViewForBrowser(browser) : nullptr;
  if (!parent || !HasIsland(parent)) return;
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  auto* owner = GetOwner(view->GetWebContents());
  if (!owner) return;
  auto* model = browser->GetTabStripModel();
  const int index = model->GetIndexOfWebContents(tab);
  // Only where the page starts below the Island's band: not with auto-hide
  // (the page is already under the Island), not in a split (each pane has
  // its own header), and not with Match site colors off.
  const bool continues = index != TabStripModel::kNoTab && !model->GetSplitForTab(index) &&
      browser->GetProfile()->GetOriginalProfile()->GetPrefs()->GetBoolean(kIslandSiteColorsPref) &&
      AutoHidePageTop(owner, owner->strip_height) == owner->strip_height;
  if (continues) {
    *band = owner->strip_height;
    *rail = RailWidth(parent);
  }
  // The host lays the band out with the same numbers the page was given.
  std::string json = "null";
  if (continues && spec) {
    auto forwarded = spec->Clone();
    forwarded.Set("band", *band);
    forwarded.Set("rail", *rail);
    json = base::WriteJson(forwarded).value_or("null");
  }
#if BUILDFLAG(IS_MAC)
  if (UsesIslandWindow()) {
    auto& page = tab->GetPrimaryPage();
    const auto* layers = spec ? spec->FindList("layers") : nullptr;
    const bool has_image = layers && std::ranges::any_of(*layers, [](const base::Value& layer) {
      const auto* image = layer.GetDict().FindString("image");
      return image && *image != "none";
    });
    if (json != "null" && (has_image || spec->contains("sunriseAt")))
      page.SetUserData(kGlassBandSpecKey, std::make_unique<GlassBandSpec>(json));
    else
      page.RemoveUserData(kGlassBandSpecKey);
    if (tab == model->GetActiveWebContents()) parent->InvalidateLayout();
  }
#endif
  // The Mac underlay can start before the separate Island host commits.
  // Only execute script in a live, trusted host with WebUI bindings.
  auto* host = view->GetWebContents();
  auto* frame = host ? host->GetPrimaryMainFrame() : nullptr;
  if (!frame || !frame->IsRenderFrameLive() || frame->IsErrorDocument() ||
      frame->GetLastCommittedURL() != GURL("chrome://blanc-prototype/host.html") ||
      !content::ChildProcessSecurityPolicy::GetInstance()->HasWebUIBindings(
          frame->GetProcess()->GetID())) return;
  frame->ExecuteJavaScript(
      base::UTF8ToUTF16(base::StringPrintf("window.BlancPrototypeHost?.pageBackdrop(%d, %s)",
          sessions::SessionTabHelper::IdForTab(tab).id(), json.c_str())), base::NullCallback());
}

#if BUILDFLAG(IS_LINUX)
void LinuxWindowButtonsChanged(views::View* parent) {
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  auto* owner = view ? GetOwner(view->GetWebContents()) : nullptr;
  if (owner && owner->window_buttons_changed) owner->window_buttons_changed.Run();
}

int LinuxWindowButtonAt(views::View* parent, int x, int y) {
  return blanc::LinuxWindowButtons::Measure(*parent).HitTest(gfx::Point(x, y));
}
#endif

bool IsCaption(views::View* parent, int x, int y) {
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  if (!view || !view->GetVisible()) return false;
  auto* owner = GetOwner(view->GetWebContents());
#if BUILDFLAG(IS_LINUX)
  const auto controls = blanc::LinuxWindowButtons::Measure(*parent);
  if (controls.leading.Contains(gfx::Point(x, y)) ||
      controls.trailing.Contains(gfx::Point(x, y))) return false;
#endif
  // While the page covers the strip (hidden, or floating), a thin band along
  // the page pane's top is the window's only drag handle, as shipping's
  // #dragBand.
  // Windows' top 5 rows are the window's resize border, so its band is 10px
  // (shipping's WINDOWS_DRAG_BAND_PX); a 6px one left a single row to drag.
#if BUILDFLAG(IS_WIN)
  constexpr int kDragBand = 10;
#else
  constexpr int kDragBand = 6;
#endif
  if (owner && (StripHiddenFor(owner) || IslandFloating(owner)) && !owner->autohide_slide)
    return y >= 0 && y < kDragBand && x >= RailWidth(parent);
  if (y < view->y() || y >= view->y() + (owner ? owner->strip_height : 68)) return false;
  // The vertical tabs rail is never a drag handle, as shipping marks the
  // whole rail no-drag: its header shares the band, and a caption there
  // turned the layout toggle's click into a window drag.
  if (x < RailWidth(parent)) return false;
  return owner && !owner->interactive_bounds.Contains(x, y - view->y()) &&
      !owner->pill_bounds.Contains(x, y - view->y()) &&
      !owner->menu_button_bounds.Contains(x, y - view->y());
}

#if defined(USE_AURA)
// #1808: the Island's web view spans its whole band (80px and more while the
// floating pill is away), but the Island owns only what IslandView's
// targeter claims there. On macOS WebContentsViewCocoa's hitTest lets AppKit
// look past it elsewhere; Aura asks the window's delegate instead, so tell it
// the Island's native window is not the target and the page beneath takes the
// event. Without this a hidden Island swallowed every click and hover along
// the top of the page.
bool IslandPassesThrough(views::View* parent, aura::Window* child, const gfx::Point& location) {
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  auto* contents = view && view->GetVisible() ? view->GetWebContents() : nullptr;
  aura::Window* native = contents ? contents->GetNativeView() : nullptr;
  if (!native || !child || !(child == native || child->Contains(native) || native->Contains(child)))
    return false;
  auto* widget = parent->GetWidget();
  auto* root = widget ? widget->GetRootView() : nullptr;
  if (!root) return false;
  // As NativeViewHostMac::IsPointTarget: the Island is the target only where
  // views would hand it the event.
  views::View* handler = root->GetEventHandlerForPoint(location);
  return !handler || !view->Contains(handler);
}
#endif

std::optional<InfoBarStyle> InfoBarStyleFor(const views::View* infobar) {
  const auto* widget = infobar ? infobar->GetWidget() : nullptr;
  auto* browser_view = widget ? BrowserView::GetBrowserViewForNativeWindow(widget->GetNativeWindow()) : nullptr;
  if (!browser_view || !HasIsland(browser_view)) return std::nullopt;
  auto* view = static_cast<views::WebView*>(IslandViewIn(browser_view));
  auto* owner = view ? GetOwner(view->GetWebContents()) : nullptr;
  if (!owner || !owner->band_color) return std::nullopt;
  const auto* colors = infobar->GetColorProvider();
  const SkColor background = colors->GetColor(ui::kColorSysSurface);
  // A floating notice is safe over the Start Page wallpaper. Never obscure
  // website controls, a split pane or another page during navigation.
  auto* active = owner->browser->GetTabStripModel()->GetActiveWebContents();
  const bool over_wallpaper = active && !HasSplitPresentation(active) &&
      IsBandStartPage(active->GetPrimaryMainFrame()->GetLastCommittedURL()) &&
      (active->GetVisibleURL() == GURL("chrome://newtab/") ||
       IsBandStartPage(active->GetVisibleURL()));
  const auto readable = [colors, background](ui::ColorId id) {
    return color_utils::BlendForMinContrast(colors->GetColor(id), background).color;
  };
  return InfoBarStyle{background, readable(kColorInfoBarForeground),
                      readable(ui::kColorLinkForeground), *owner->band_color,
                      over_wallpaper};
}

std::optional<SkColor> WindowButtonBand(views::View* browser_view) {
  const auto* widget = browser_view ? browser_view->GetWidget() : nullptr;
  if (!widget || !HasIsland(browser_view) ||
      widget->GetNativeTheme()->GetColorProviderKey(nullptr).forced_colors !=
          ui::ColorProviderKey::ForcedColors::kNone)
    return std::nullopt;
  auto* view = static_cast<views::WebView*>(IslandViewIn(browser_view));
  auto* owner = view ? GetOwner(view->GetWebContents()) : nullptr;
  return owner ? owner->band_color : std::nullopt;
}

#if BUILDFLAG(IS_LINUX)
namespace {
int Luma(SkColor color) {
  return (299 * SkColorGetR(color) + 587 * SkColorGetG(color) +
          114 * SkColorGetB(color)) / 1000;
}
// A toolkit's button with its symbol in |ink|, which is white or near black.
// What is already that tone goes: the light shadow a light GTK theme draws
// under its dark symbols would otherwise thicken them. |full| is how far from
// |ink| the symbol's own tone is, so the symbol comes out solid.
class BandInkSource : public gfx::ImageSkiaSource {
 public:
  BandInkSource(const gfx::ImageSkia& image, SkColor ink, int full)
      : image_(image), ink_(ink), full_(full) {}
  gfx::ImageSkiaRep GetImageForScale(float scale) override {
    const gfx::ImageSkiaRep& rep = image_.GetRepresentation(scale);
    if (rep.is_null()) return rep;
    const SkBitmap& from = rep.GetBitmap();
    SkBitmap to;
    to.allocN32Pixels(from.width(), from.height());
    for (int y = 0; y < from.height(); ++y) {
      for (int x = 0; x < from.width(); ++x) {
        const SkColor color = from.getColor(x, y);
        const int away = std::min(full_, std::abs(Luma(color) - Luma(ink_)));
        *to.getAddr32(x, y) = SkPreMultiplyColor(
            SkColorSetA(ink_, SkColorGetA(color) * away / full_));
      }
    }
    return gfx::ImageSkiaRep(to, rep.scale());
  }

 private:
  const gfx::ImageSkia image_;
  const SkColor ink_;
  const int full_;
};
}  // namespace

void KeepWindowButtonReadable(views::Button* button, SkColor band) {
  const SkColor readable = color_utils::GetColorWithMaxContrast(band);
  auto* image_button = static_cast<views::ImageButton*>(button);
  for (int i = 0; i < views::Button::STATE_COUNT; ++i) {
    const auto state = static_cast<views::Button::ButtonState>(i);
    const gfx::ImageSkia image = image_button->GetImage(state);
    if (image.isNull()) continue;
    // The tone of the button's most opaque pixels: a lone symbol, or a filled
    // shape. A theme's shadow under the symbol is fainter, so it doesn't count.
    const SkBitmap bitmap = image.GetRepresentation(1.0f).GetBitmap();
    const auto each = [&bitmap](auto visit) {
      for (int y = 0; y < bitmap.height(); ++y)
        for (int x = 0; x < bitmap.width(); ++x) visit(bitmap.getColor(x, y));
    };
    uint32_t opaque = 0;
    each([&](SkColor color) { opaque = std::max<uint32_t>(opaque, SkColorGetA(color)); });
    uint64_t red = 0, green = 0, blue = 0, solid = 0;
    each([&](SkColor color) {
      if (!SkColorGetA(color) || SkColorGetA(color) * 10 < opaque * 9) return;
      red += SkColorGetR(color);
      green += SkColorGetG(color);
      blue += SkColorGetB(color);
      ++solid;
    });
    if (!solid) continue;
    const SkColor ink = SkColorSetRGB(red / solid, green / solid, blue / solid);
    // 3:1, what WCAG 1.4.11 asks of a control's graphic.
    if (color_utils::GetContrastRatio(ink, band) >= 3) continue;
    const int full = std::max(1, std::abs(Luma(ink) - Luma(readable)));
    image_button->SetImageModel(state, ui::ImageModel::FromImageSkia(gfx::ImageSkia(
        std::make_unique<BandInkSource>(image, readable, full), image.size())));
  }
}
#endif

ui::ImageModel InfoBarMark() {
  static const base::NoDestructor<gfx::ImageSkia> mark([] {
    // Share the default profile's Sunrise 2 artwork at both device scales.
    const gfx::ImageSkia* logo =
        ui::ResourceBundle::GetSharedInstance().GetImageSkiaNamed(IDR_PRODUCT_LOGO_32);
    if (!logo || logo->isNull()) return gfx::ImageSkia();
    return gfx::ImageSkiaOperations::CreateResizedImage(*logo,
        skia::ImageOperations::RESIZE_BEST, gfx::Size(24, 24));
  }());
  return mark->isNull() ? ui::ImageModel() : ui::ImageModel::FromImageSkia(*mark);
}

void RestoreExtensions(views::View* parent) {
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  if (!view) return;
  // The window is going away: nothing of the Island's may still point at it.
  if (auto* owner = GetOwner(view->GetWebContents())) owner->DropMainMenu();
  auto* browser_view = static_cast<BrowserView*>(parent);
  if (!browser_view->toolbar()) return;
  auto* toolbar = browser_view->toolbar();
  auto* extensions = toolbar->extensions_container_for_testing();
  // Restore original ownership before BrowserView tears down its children,
  // from the browser view or the Island's own window (macOS glass).
  if (extensions && extensions->parent() && extensions->parent() != toolbar)
    toolbar->AddChildView(extensions->parent()->RemoveChildViewT(extensions));
}

// Transient presentation only: native split membership and saved column ratio
// remain authoritative while narrow windows stack or focus panes.
void AdjustSplitLayout(const MultiContentsView* view, views::ProposedLayout* layout) {
  if (!IsEnabled()) return;
  Owner* owner = nullptr;
  BrowserView* browser_view = nullptr;
  for (auto* candidate : Owner::Live()) {
    auto* bv = BrowserView::GetBrowserViewForBrowser(candidate->browser);
    if (bv && bv->multi_contents_view() == view) { owner = candidate; browser_view = bv; break; }
  }
  if (!owner) return;
  auto* model = owner->browser->GetTabStripModel();
  // Floating Glance (F34): the main page keeps the whole pane and the
  // reference floats over it in the card. Nothing shows until the host has
  // placed the card.
  if (owner->glance_main >= 0 && model->active_index() >= 0 && model->GetSplitForTab(model->active_index()) &&
      view->contents_container_views().size() == 2) {
    const auto& containers = view->contents_container_views();
    const int width = layout->host_size.width(), height = layout->host_size.height();
    // origin is the container's position in browser_view coordinates: the
    // card's actual screen position must stay fixed to that (plus the
    // window's own, unchanging origin) regardless of where Auto-hide
    // currently has the Island, so glance_page is placed from this raw
    // value, never from an Island-relative one.
    gfx::Point origin;
    views::View::ConvertPointToTarget(view, browser_view, &origin);
    gfx::Rect page = owner->glance_page;
    page.Offset(-origin.x(), -origin.y());
    for (auto& child : layout->child_layouts) {
      if (child.child_view == containers[0]) { child.bounds = gfx::Rect(0, 0, width, height); child.visible = true; }
      else if (child.child_view == containers[1]) { child.bounds = page; child.visible = true; }
      else if (std::string(child.child_view->GetClassName()) == "MultiContentsResizeArea") child.bounds = gfx::Rect();
    }
    if (width <= 0 || width != view->width() || height != view->height()) return;
    owner->split_hit_regions = owner->glance_ring;
    // The page area is fixed to the window: below the Island's resting band,
    // whatever Auto-hide is doing to the page. Reported Island-relative, as
    // splitGeometry.islandY is, so the test harness's window-space
    // conversion (adding islandY back) lands on the same fixed area on
    // every sample regardless of where Auto-hide currently has the Island.
    auto* island = IslandViewIn(browser_view);
    const int island_relative_origin_y = island ? origin.y() - island->y() : origin.y();
    const int band = island ? BaseHeaderHeight(browser_view) - island->y() : island_relative_origin_y;
    owner->split_geometry = base::DictValue().Set("mode", "glance").Set("islandY", island ? island->y() : 0).Set("pageArea", base::DictValue()
        .Set("x", origin.x()).Set("y", band).Set("width", width).Set("height", island_relative_origin_y + height - band));
    return;
  }
  if (model->active_index() < 0 || !model->GetSplitForTab(model->active_index()) ||
      !model->GetActiveWebContents()->GetUserData(kPersistentSplitKey)) {
    owner->split_geometry.clear(); owner->split_hit_regions.clear();
    // A Glance over what remains of a split: only its card takes input.
    if (owner->overlay_glance >= 0) owner->split_hit_regions = owner->glance_ring;
    return;
  }
  const auto& containers = view->contents_container_views();
  if (containers.size() != 2) return;
  const int width = layout->host_size.width(), height = layout->host_size.height();
  // Shipping Blanc's card contract: 8px around and between panes, 1px border.
  const int card_width = std::max(0, width - 16);
  const int card_height = std::max(0, height - 16);
  const bool columns = card_width >= 608;
  const bool rows = !columns && card_height >= 388;
  const int first = columns ? std::clamp(static_cast<int>(std::round((card_width - 8) * view->GetSplitRatio())), 300, card_width - 308)
      : rows ? (card_height - 8) / 2 : 0;
  std::array<gfx::Rect, 2> panes;
  gfx::Rect gutter;
  if (columns) {
    panes[0] = gfx::Rect(8, 8, first, card_height);
    gutter = gfx::Rect(8 + first, 8, 8, card_height);
    panes[1] = gfx::Rect(16 + first, 8, card_width - first - 8, card_height);
  } else if (rows) {
    panes[0] = gfx::Rect(8, 8, card_width, first);
    gutter = gfx::Rect(8, 8 + first, card_width, 8);
    panes[1] = gfx::Rect(8, 16 + first, card_width, card_height - first - 8);
  } else {
    panes[view->GetActiveIndex()] = gfx::Rect(8, 8, card_width, card_height);
  }
  gfx::Point origin;
  views::View::ConvertPointToTarget(view, browser_view, &origin);
  if (auto* island = IslandViewIn(browser_view)) origin.Offset(-island->x(), -island->y());
  auto encode = [](const gfx::Rect& r) { return base::DictValue().Set("x", r.x()).Set("y", r.y()).Set("width", r.width()).Set("height", r.height()); };
  base::ListValue headers, frames;
  std::vector<gfx::Rect> hit_regions;
  for (int i = 0; i < 2; ++i) {
    auto frame = panes[i]; frame.Offset(origin.x(), origin.y());
    frames.Append(encode(frame));
    gfx::Rect header;
    if (!panes[i].IsEmpty()) {
      const int w = std::min(panes[i].width(), i == view->GetActiveIndex() ? 37 : owner->split_corner_widths[i]);
      const int h = std::min(36, panes[i].height());
      header = gfx::Rect(frame.right() - w, frame.bottom() - h, w, h);
      // Only the actual corner tab owns input, never its transparent fillets.
      hit_regions.emplace_back(header.x() + 7, header.y() + 7,
          std::max(0, w - 7), std::max(0, h - 7));
    }
    headers.Append(encode(header));
    auto page = panes[i]; page.Inset(gfx::Insets(1));
    for (auto& child : layout->child_layouts) {
      if (child.child_view == containers[i]) { child.bounds = page; child.visible = true; }
    }
  }
  for (auto& child : layout->child_layouts)
    if (std::string(child.child_view->GetClassName()) == "MultiContentsResizeArea") child.bounds = gfx::Rect();
  gutter.Offset(origin.x(), origin.y());
  if (columns) hit_regions.push_back(gutter);
  // Preferred-size probes cannot replace applied input regions or metadata.
  if (width <= 0 || width != view->width() || height != view->height()) return;
  // A Glance over the split: its card takes input, and the corner tabs and
  // divider under it don't.
  if (owner->overlay_glance >= 0 && !owner->glance_ring.empty()) {
    gfx::Rect card;
    for (const auto& r : owner->glance_ring) card.Union(r);
    std::erase_if(hit_regions, [&](const gfx::Rect& r) { return r.Intersects(card); });
    hit_regions.insert(hit_regions.end(), owner->glance_ring.begin(), owner->glance_ring.end());
  }
  owner->split_hit_regions = std::move(hit_regions);
  owner->split_geometry = base::DictValue().Set("mode", columns ? "columns" : rows ? "rows" : "focus")
      .Set("headers", std::move(headers)).Set("frames", std::move(frames)).Set("divider", encode(gutter))
      .Set("originX", origin.x() + 8).Set("usableWidth", std::max(1, card_width - 8));
  // Draw the corners at their new sizes now, not at the next snapshot poll.
  const int active_pane = view->GetActiveIndex();
  if (std::exchange(owner->split_active_pane, active_pane) != active_pane) RefreshHostSoon(owner);
}

void StepExtensionsPillSlide(Owner* owner) {
  auto* browser_view = BrowserViewFor(owner);
  auto* extensions = browser_view && browser_view->toolbar()
      ? browser_view->toolbar()->extensions_container_for_testing() : nullptr;
  auto& slide = owner->extensions_pill_slide;
  if (!slide || !extensions) {
    slide.reset();
    owner->extensions_pill_timer.Stop();
    return;
  }
  const double progress = std::max(0.0, (base::TimeTicks::Now() - slide->start) / slide->duration);
  const bool done = progress >= 1;
  owner->extensions_pill_y = done ? slide->to
      : slide->from + (slide->to - slide->from) * autohide::EaseOutCubic(progress);
  SetExtensionsPillOffset(owner, extensions);
  if (done) {
    slide.reset();
    owner->extensions_pill_timer.Stop();
    Relayout(owner);  // A pill that has left takes the view with it.
  }
}

// The floating pill slides in CSS (styles.css: translateY over its height,
// ease-out cubic). The Extensions view drawn over it is native, so it runs the
// same slide from wherever it is now, and stays visible until it has left.
void SlideExtensionsWithPill(Owner* owner, views::View* extensions) {
  const bool floating = IslandFloating(owner) && !owner->float_frame.IsEmpty();
  const double target = floating && owner->float_bounds.IsEmpty() ? -owner->float_frame.height() : 0;
  const bool had_frame = std::exchange(owner->extensions_pill_had_frame, floating);
  if (target == owner->extensions_pill_target) return;
  owner->extensions_pill_target = target;
  owner->extensions_pill_timer.Stop();
  owner->extensions_pill_slide.reset();
  if (!floating || !had_frame || gfx::Animation::PrefersReducedMotion()) {
    owner->extensions_pill_y = target;
    SetExtensionsPillOffset(owner, extensions);
    return;
  }
  // Timed to the pill as measured: leaving, its CSS transition began just
  // earlier than this layout; arriving, its frame takes a moment more to draw.
  owner->extensions_pill_slide = Owner::ExtensionsPillSlide{
      owner->extensions_pill_y, target, base::TimeTicks::Now() + base::Milliseconds(target == 0 ? 10 : -8),
      base::Milliseconds(target == 0 ? autohide::kSlideInMs : autohide::kSlideOutMs)};
  StepExtensionsPillSlide(owner);
  owner->extensions_pill_timer.Start(FROM_HERE, base::Milliseconds(16),
      base::BindRepeating(&StepExtensionsPillSlide, base::Unretained(owner)));
}

#if BUILDFLAG(IS_MAC)
namespace {

// Phase 4 (kBlancMacLiquidGlass, on by default). Chromium draws a
// window's pages and Views in one layer beneath every native view, so glass
// anywhere in the browser window covers the Island (found 2026-12-12). With
// the switch on, the Island moves into its own see-through child window laid
// exactly over the browser view, in the same coordinates, and the glass sits
// beneath that window's drawing. The window lets the mouse through to the
// browser window except over what the Island draws (IslandGlassMac).
// ⌘W and the like close tabs, never the Island's window.
class IslandWindowDelegate : public views::WidgetDelegate {
 public:
  bool OnCloseRequested(views::Widget::ClosedReason) override { return false; }
};

// Keep the widget's inherited key intact. A widget-wide mode override also
// changes prefers-color-scheme in the host that decides the glass tone.
class IslandWidget : public views::Widget {
 public:
  const ui::ColorProvider* DarkColors() const {
    auto key = GetColorProviderKey();
    key.color_mode = ui::ColorProviderKey::ColorMode::kDark;
    return ui::ColorProviderManager::Get().GetColorProviderFor(key);
  }
};

class IslandWindow : public views::WidgetObserver {
 public:
  IslandWindow(views::Widget* browser, views::View* browser_view)
      : browser_(browser), browser_view_(browser_view) {
    views::Widget::InitParams params(views::Widget::InitParams::CLIENT_OWNS_WIDGET,
                                     views::Widget::InitParams::TYPE_POPUP);
    params.parent = browser->GetNativeView();
    params.delegate = &delegate_;
    params.opacity = views::Widget::InitParams::WindowOpacity::kTranslucent;
    params.activatable = views::Widget::InitParams::Activatable::kYes;
    params.shadow_type = views::Widget::InitParams::ShadowType::kNone;
    // Until the glass's pointer watch runs, the page keeps every click.
    params.accept_events = false;
    params.name = "BlancIslandWindow";
    widget_ = std::make_unique<IslandWidget>();
    widget_->Init(std::move(params));
    widget_->SetContentsView(std::make_unique<views::View>());
    observations_.AddObservation(browser);
    observations_.AddObservation(widget_.get());
  }
  IslandWidget* widget() { return widget_.get(); }
  views::Widget* browser() { return browser_; }

  void OnWidgetDestroying(views::Widget* widget) override;
  // The Island moves only once its window is on screen (LayoutIsland): during
  // the first layouts the browser isn't fully built for its hit tests.
  void OnWidgetVisibilityChanged(views::Widget* widget, bool visible) override {
    if (widget == browser_ && visible) browser_view_->InvalidateLayout();
  }
  // The Island sat out a resize (LayoutIsland); it takes its new width now.
  void OnWidgetUserResizeEnded(views::Widget* widget) override {
    if (widget == browser_) browser_view_->InvalidateLayout();
  }
  // While the Island has the keyboard the browser window still looks active,
  // as it does under Chromium's own bubbles.
  void OnWidgetActivationChanged(views::Widget* widget, bool active) override {
    if (widget == widget_.get()) paint_as_active_ = active ? browser_->LockPaintAsActive() : nullptr;
  }

 private:
  raw_ptr<views::Widget> browser_;
  raw_ptr<views::View> browser_view_;
  IslandWindowDelegate delegate_;
  std::unique_ptr<IslandWidget> widget_;
  std::unique_ptr<views::Widget::PaintAsActiveLock> paint_as_active_;
  base::ScopedMultiSourceObservation<views::Widget, views::WidgetObserver> observations_{this};
};

std::map<views::Widget*, std::unique_ptr<IslandWindow>>& IslandWindows() {
  static base::NoDestructor<std::map<views::Widget*, std::unique_ptr<IslandWindow>>> windows;
  return *windows;
}

// The Island (and its page) closes with its browser window, as it did as a
// child of the browser view. Deletes `this`.
void IslandWindow::OnWidgetDestroying(views::Widget* widget) {
  if (widget != browser_) return;
  // Chromium's Extensions container lives in this window; the toolbar still
  // points at it, so it goes back before this window takes it down.
  RestoreExtensions(browser_view_.get());
  observations_.RemoveAllObservations();
  paint_as_active_.reset();
  auto node = IslandWindows().extract(widget);
}

// The Island window draws above AppKit's rim and drop shadow. Put the
// wallpaper in the browser's band instead, below the entire glass view.
// This small, inert WebUI uses the host's painter without loading the
// Island or receiving its bridge. Reuse it across Start Pages in a window.
class GlassBandWallpaper final : public views::WebView {
  METADATA_HEADER(GlassBandWallpaper, views::WebView)

 public:
  explicit GlassBandWallpaper(Profile* profile) : views::WebView(profile) {
    SetCanProcessEventsWithinSubtree(false);
    GetViewAccessibility().SetIsIgnored(true);
    const GURL url("chrome://blanc-prototype/glass-band.html");
    GetWebContents(url)->SetPageBaseBackgroundColor(SK_ColorTRANSPARENT);
    LoadInitialURL(url);
  }

  FocusBehavior GetFocusBehavior() const override { return FocusBehavior::NEVER; }

  void SetBackdrop(const std::string& json) {
    if (json_ == json) return;
    json_ = json;
    if (GetWebContents()->IsDocumentOnLoadCompletedInPrimaryMainFrame())
      PaintBackdrop();
  }

 private:
  void DocumentOnLoadCompletedInPrimaryMainFrame() override { PaintBackdrop(); }

  void PaintBackdrop() {
    auto* frame = GetWebContents()->GetPrimaryMainFrame();
    if (json_.empty() || !frame || !frame->IsRenderFrameLive() || frame->IsErrorDocument() ||
        frame->GetLastCommittedURL() != GURL("chrome://blanc-prototype/glass-band.html") ||
        !content::ChildProcessSecurityPolicy::GetInstance()->HasWebUIBindings(
            frame->GetProcess()->GetID())) return;
    frame->ExecuteJavaScript(base::UTF8ToUTF16("window.BlancBandBackdrop.paint(" + json_ + ")"),
                             base::NullCallback());
  }

  std::string json_;
};

BEGIN_METADATA(GlassBandWallpaper)
END_METADATA

bool UsesIslandWindow() {
  return base::FeatureList::IsEnabled(kBlancMacLiquidGlass) &&
         base::mac::MacOSMajorVersion() >= 26;
}

bool IslandOwnsScreenPoint(views::View* view, const gfx::Point& screen) {
  if (!view->IsDrawn()) return false;
  gfx::Point point = screen;
  views::View::ConvertPointFromScreen(view, &point);
  if (!view->HitTestPoint(point)) return false;
  // The band's empty stretches drag the window: the browser window takes
  // those presses and drags itself, as when the Island lived in it.
  views::View* host = static_cast<IslandView*>(view)->Host();
  gfx::Point in_host = screen;
  views::View::ConvertPointFromScreen(host, &in_host);
  return !IsCaption(host, in_host.x(), in_host.y());
}

IslandWindow* IslandWindowFor(Owner* owner) {
  auto* widget = owner && owner->view ? owner->view->GetWidget() : nullptr;
  for (auto& [browser, window] : IslandWindows())
    if (window->widget() == widget) return window.get();
  return nullptr;
}

void SetIslandGlassTone(Owner* owner, std::optional<bool> dark) {
  auto* browser_view = owner && owner->view ? BrowserViewFor(owner) : nullptr;
  auto* container = browser_view && browser_view->toolbar()
      ? browser_view->toolbar()->extensions_container_for_testing() : nullptr;
  if (auto* button = container ? container->GetExtensionsButton() : nullptr)
    button->SetBlancGlassTone(dark);
}

void ActivateIslandWindow(Owner* owner) {
  auto* window = IslandWindowFor(owner);
  // Only from the active browser window: never bring Blanc forward.
  if (window && !window->widget()->IsActive() && window->browser()->IsActive())
    window->widget()->Activate();
}

void ActivateBrowserWindow(Owner* owner) {
  auto* window = IslandWindowFor(owner);
  if (window && window->widget()->IsActive()) window->browser()->Activate();
}

bool IslandWindowActive(Owner* owner) {
  auto* window = IslandWindowFor(owner);
  return window && window->widget()->IsActive();
}

void SendGlassButtons(Owner* owner) {
  if (!owner->glass || !owner->view) return;
  auto* contents = owner->view->GetWebContents();
  if (!contents->GetPrimaryMainFrame()->IsRenderFrameLive()) return;
  gfx::Point origin;
  views::View::ConvertPointToWidget(owner->view, &origin);
  // Island CSS px, for the band's cutouts (host.js glassBandClip).
  const double zoom = blink::ZoomLevelToZoomFactor(content::HostZoomMap::GetZoomLevel(contents));
  std::vector<gfx::RectF> buttons = owner->glass->WindowButtons();
  for (gfx::RectF& button : buttons) {
    button.Offset(-origin.x(), -origin.y());
    button.Scale(1 / zoom);
  }
  if (buttons == owner->glass_buttons) return;
  owner->glass_buttons = buttons;
  std::string payload = "[";
  for (const gfx::RectF& b : buttons)
    payload += base::StringPrintf("%s{x:%.2f,y:%.2f,width:%.2f,height:%.2f}", payload.size() > 1 ? "," : "",
                                  b.x(), b.y(), b.width(), b.height());
  payload += "]";
  contents->GetPrimaryMainFrame()->ExecuteJavaScript(
      base::UTF8ToUTF16("window.blancPrototypeEvent?.('glassWindowButtons'," + payload + ")"),
      base::NullCallback());
}

// Glass needs both the page's handler (glass_changed) and the Island's own
// window; whichever arrives second creates it.
void CreateIslandGlass(Owner* owner) {
  views::View* view = owner->view;
  auto* widget = view ? view->GetWidget() : nullptr;
  if (owner->glass || !owner->glass_changed || !widget) return;
  if (!std::ranges::any_of(IslandWindows(), [widget](const auto& entry) {
        return entry.second->widget() == widget;
      }))
    return;
  owner->glass = blanc::IslandGlassMac::Create(
      widget->GetNativeWindow(), owner->glass_changed,
      base::BindRepeating(&IslandOwnsScreenPoint, base::Unretained(view)));
  if (!owner->glass) return;
  owner->glass->Layout(IsPageFullscreen(owner->browser.get()), view->x(), view->width());
  owner->glass_buttons.clear();
  SendGlassButtons(owner);
}

}  // namespace

const ui::ColorProvider* DarkIslandColors(const views::Widget* widget) {
  for (const auto& [browser, window] : IslandWindows()) {
    if (window && window->widget() == widget)
      return window->widget()->DarkColors();
  }
  return nullptr;
}
#endif

views::View* IslandViewIn(const views::View* parent) {
  if (!parent) return nullptr;
  if (auto* view = parent->GetViewByID(kIslandViewId)) return const_cast<views::View*>(view);
#if BUILDFLAG(IS_MAC)
  auto& windows = IslandWindows();
  auto it = windows.find(const_cast<views::Widget*>(parent->GetWidget()));
  if (it != windows.end()) return it->second->widget()->GetContentsView()->GetViewByID(kIslandViewId);
#endif
  return nullptr;
}

int IslandStackIndex(const views::View* parent, const views::View* island) {
  if (!parent || !island) return -1;
  if (auto index = parent->GetIndexOf(island)) return static_cast<int>(*index);
  // A child window draws above its parent window and everything in it.
  auto* widget = island->GetWidget();
  return widget && widget != parent->GetWidget() && widget->parent() == parent->GetWidget()
             ? static_cast<int>(parent->children().size()) : -1;
}

bool IslandTakesClick(views::View* parent, views::View* island, const gfx::Point& screen) {
  if (!parent || !island) return false;
#if BUILDFLAG(IS_MAC)
  if (island->GetWidget() != parent->GetWidget()) {
    if (IslandOwnsScreenPoint(island, screen)) return true;
    // The band's empty stretches pass the press to the browser window, which
    // drags itself, as the band does in the browser window: still the band's.
    gfx::Point point = screen;
    views::View::ConvertPointFromScreen(island, &point);
    gfx::Point in_host = screen;
    views::View* host = static_cast<IslandView*>(island)->Host();
    views::View::ConvertPointFromScreen(host, &in_host);
    return island->IsDrawn() && island->HitTestPoint(point) && IsCaption(host, in_host.x(), in_host.y());
  }
#endif
  gfx::Point point = screen;
  views::View::ConvertPointFromScreen(parent, &point);
  for (views::View* hit = parent->GetEventHandlerForPoint(point); hit; hit = hit->parent())
    if (hit == island) return true;
  return false;
}

#if BUILDFLAG(IS_MAC)
// How long the Island's window keeps its picture while the Island's page draws
// itself at a new width. macOS otherwise gives a page in this process no time
// (BrowserCompositorMac::GetResizeDeadlinePolicy): the old picture showed at
// the new width first, with the pill off to one side.
constexpr uint32_t kIslandResizeDeadlineFrames = 10;
// Room beside the pill, on each side, in which its width doesn't depend on the
// window's: the window buttons' inset and a margin.
constexpr int kIslandResizeSide = 120;
#endif

void LayoutIsland(views::View* parent, int top) {
  auto* view = static_cast<views::WebView*>(IslandViewIn(parent));
  if (!view) return;
  auto* owner = GetOwner(view->GetWebContents());
#if BUILDFLAG(IS_MAC)
  if (owner && UsesIslandWindow() && parent->GetWidget()) {
    auto& entry = IslandWindows()[parent->GetWidget()];
    if (!entry) entry = std::make_unique<IslandWindow>(parent->GetWidget(), parent);
    auto* root = entry->widget()->GetContentsView();
    if (view->parent() != root && parent->GetWidget()->IsVisible()) {
      root->AddChildView(view->parent()->RemoveChildViewT(view));
      CreateIslandGlass(owner);
    }
    if (view->parent() == root) {
      entry->widget()->SetBounds(parent->GetBoundsInScreen());
      if (!entry->widget()->IsVisible()) entry->widget()->ShowInactive();
    }
  }
#endif
  // An attach/reorder can raise the native page ancestor above the Island.
  // Repair only that relationship, preserving settings and extension layers.
  auto* bv = static_cast<BrowserView*>(parent);
  views::View* page = bv->multi_contents_view();
  if (page) {
    while (page->parent() && page->parent() != parent) page = page->parent();
    const auto page_index = parent->GetIndexOf(page);
    const auto island_index = parent->GetIndexOf(view);
    if (page_index && island_index && *page_index > *island_index)
      parent->ReorderChildView(page, *island_index);
  }
  // Auto-hide's push style moves the Island with the page's top: above the
  // window while hidden, sliding in above the page as it moves down. The
  // rail keeps its column, and a floating Island stays at the top.
  // Glance's card lives in this host too. Keep the host fixed to the
  // window and animate only its strip, so neither the card nor its page
  // inherits the pushed Island's changing origin.
  if (owner && !owner->vertical && owner->glance_main < 0 && !IslandFloating(owner))
    top += HeaderHeight(parent) - BaseHeaderHeight(parent);
  if (owner) SyncWindowButtons(owner);
  const int available = std::max(0, parent->height() - top);
  int left = 0;
  int width = parent->width();
#if BUILDFLAG(IS_MAC)
  // macOS steps a zoom without returning to the run loop, and a step that
  // waits for the Island's page misses its frame: the page below then shows at
  // its next size before the window gets there. Dragging an edge, new sizes
  // come faster than the Island's page draws them, and its icons stood still
  // while its glass moved. At rest the Island is one centered pill, so leave
  // its page alone and move its finished picture by half of the width gained;
  // it lays itself out once, at the end. Where the pill may have to narrow, it
  // is laid out at each size.
  const bool resizing = owner && owner->glass && view->parent() != parent &&
      owner->height == owner->strip_height && !owner->vertical && owner->split_geometry.empty() &&
      owner->glance_main < 0 && !IslandFloating(owner) && owner->glass->WindowResizing() &&
      std::min(width, view->width()) >= owner->pill_bounds.width() + 2 * kIslandResizeSide;
  if (owner && !resizing) owner->resize_width.reset();
  if (resizing && !owner->resize_width && view->width() != width)
    owner->resize_width = view->width();
  if (owner && owner->resize_width) {
    left = (width - *owner->resize_width) / 2;
    width = *owner->resize_width;
  }
  auto* resized_page = owner && view->width() != width
      ? view->web_contents()->GetRenderWidgetHostView() : nullptr;
  if (resized_page) resized_page->SetForceSpecifiedDeadline(kIslandResizeDeadlineFrames);
#endif
  view->SetBounds(left, top, width,
                  std::min(owner && (owner->vertical || !owner->split_geometry.empty()) ? available
                           : owner ? std::max({owner->height, HeaderHeight(parent),
                                               IslandFloating(owner) ? owner->float_frame.bottom() : 0})
                           : 68, available));
#if BUILDFLAG(IS_MAC)
  if (resized_page) resized_page->SetForceSpecifiedDeadline(std::nullopt);
#endif
#if BUILDFLAG(IS_LINUX)
  blanc::RegisterTabSwitchAccelerators(*view);
  LinuxWindowButtonsChanged(parent);
#endif
#if BUILDFLAG(IS_MAC)
  // The Island in its own window leaves the window buttons' corner of the
  // band open (they belong to the browser window). The browser window paints
  // the band's color under the band, so that corner matches the band.
  if (owner && view->parent() != parent) {
    auto* band = owner->band_under.view();
    if (!band) {
      band = parent->AddChildView(std::make_unique<views::View>());
      owner->band_under.SetView(band);
    }
    band->SetBounds(0, view->y(), parent->width(), owner->strip_height);
    band->SetVisible(owner->band_color.has_value() && !StripHiddenFor(owner) && !IslandFloating(owner));
    if (owner->band_color && owner->band_under_color != owner->band_color) {
      owner->band_under_color = owner->band_color;
      band->SetBackground(views::CreateSolidBackground(*owner->band_color));
    }
    // Only the active Start Page can continue into the reserved strip.
    // An installed theme supplies its own frame, as in host.js paintBackdrop.
    auto* active = owner->browser->GetTabStripModel()->GetActiveWebContents();
    const GlassBandSpec* backdrop = nullptr;
    if (owner->glass_enabled && band->GetVisible() && active &&
        IsBandStartPage(active->GetPrimaryMainFrame()->GetLastCommittedURL())) {
      auto* theme = ThemeServiceFactory::GetForProfile(owner->browser->GetProfile());
      if (!theme || !theme->UsingExtensionTheme())
        backdrop = static_cast<const GlassBandSpec*>(
            active->GetPrimaryPage().GetUserData(kGlassBandSpecKey));
    }
    auto* wallpaper = static_cast<GlassBandWallpaper*>(owner->band_wallpaper.view());
    if (backdrop) {
      if (!wallpaper) {
        wallpaper = band->AddChildView(std::make_unique<GlassBandWallpaper>(
            owner->browser->GetProfile()));
        owner->band_wallpaper.SetView(wallpaper);
      }
      wallpaper->SetBoundsRect(band->GetLocalBounds());
      wallpaper->SetBackdrop(backdrop->json);
    }
    if (wallpaper) wallpaper->SetVisible(backdrop != nullptr);
  }
#endif
  if (!owner) return;
  auto* browser_view = static_cast<BrowserView*>(parent);
  if (!browser_view->toolbar()) return;
  auto* extensions = browser_view->toolbar()->extensions_container_for_testing();
  const bool page_fullscreen = IsPageFullscreen(browser_view->browser());
  view->SetVisible(!page_fullscreen);
  // The host's positions for a new width come after it, and only at the end of
  // a zoom. The pill stays centered: until then, move what sits over it by half
  // of the width gained.
  int recenter = 0;
#if BUILDFLAG(IS_MAC)
  if (owner->geometry_width > 0) recenter = (view->width() - owner->geometry_width) / 2;
#endif
  // Over the Island's downloads button, for Chromium's download popup. It
  // draws nothing, takes no input and isn't in the accessibility tree.
  {
    auto* anchor = owner->downloads_anchor.view();
    if (anchor && anchor->parent() != view->parent()) {
      anchor->parent()->RemoveChildViewT(anchor);
      anchor = nullptr;
    }
    if (!anchor) {
      auto created = std::make_unique<views::View>();
      created->SetCanProcessEventsWithinSubtree(false);
      created->GetViewAccessibility().SetIsIgnored(true);
      anchor = view->parent()->AddChildView(std::move(created));
      owner->downloads_anchor.SetView(anchor);
    }
    auto bounds = owner->downloads_button_bounds;
    bounds.Offset(view->x() + recenter, view->y());
    anchor->SetBoundsRect(bounds);
    anchor->SetVisible(!page_fullscreen && !bounds.IsEmpty());
  }
#if BUILDFLAG(IS_MAC)
  if (owner->glass) {
    owner->glass->Layout(page_fullscreen, view->x(), view->width());
    SendGlassButtons(owner);
  }
#endif
  if (!extensions) return;
  // LayoutIsland owns this slot. As in ExtensionsToolbarDesktop, the
  // animating layout needs a reset when its host changes visibility.
  const auto set_extensions_visible = [extensions](bool visible) {
    const bool was_visible = extensions->GetVisible();
    extensions->SetVisible(visible);
    if (was_visible != extensions->GetVisible())
      extensions->GetAnimatingLayoutManager()->ResetLayout();
  };
  if (page_fullscreen) {
    set_extensions_visible(false);
    return;
  }
  // Keep Chromium's real action views, menu, active-tab grants and popup
  // anchors. Only their parent and geometry change; no extension state changes.
  // Over the Island, in its window (native glass on macOS) or the browser view.
  if (extensions->parent() != view->parent()) {
    view->parent()->AddChildView(extensions->parent()->RemoveChildViewT(extensions));
  }
  auto bounds = owner->extension_bounds;
  bounds.Offset(view->x() + recenter, top);
  if (owner->glance_main >= 0 && !owner->vertical && !IslandFloating(owner))
    bounds.Offset(0, HeaderHeight(parent) - BaseHeaderHeight(parent));
  // Sliding, it may hang above the window; shrinking it would squash it.
  if (!owner->autohide_slide) bounds.Intersect(parent->GetLocalBounds());
  const bool resized = extensions->width() != bounds.width();
  extensions->SetBoundsRect(bounds);
  if (resized) extensions->OnPinnedActionsChanged();
  SlideExtensionsWithPill(owner, extensions);
  // A hidden strip has none showing, once its slide has carried them off; a
  // floating Island shows them only while its pill does, where the pill copies
  // the strip's place for them.
  set_extensions_visible(owner->height == owner->strip_height && !bounds.IsEmpty() &&
                         (IslandFloating(owner)
                              ? !owner->float_bounds.IsEmpty() || owner->extensions_pill_slide.has_value()
                              : !StripHiddenFor(owner) || owner->autohide_slide.has_value()));
}
std::unique_ptr<settings::SettingsPageUIHandler> CreateSettingsHandler(Profile* profile) {
  return std::make_unique<ChromiumSettingsHandler>(profile);
}

}  // namespace blanc_prototype
