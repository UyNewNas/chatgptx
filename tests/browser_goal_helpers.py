"""Shared native-composer Goal interactions for offline browser fixtures."""


def pane_frame(page, index=0):
    return page.frame_locator("#cgm-root iframe").nth(index)


def native_editor(page, index=0):
    return pane_frame(page, index).locator("#prompt-textarea")


def goal_bar(page, index=0):
    return pane_frame(page, index).locator("[data-cgm-goal-bar]")


def open_goal_editor(page, editing=False, index=0):
    label = "编辑当前 Goal" if editing else "单会话 Goal 开关"
    pane = page.locator("#cgm-root .cgm-pane").nth(index)
    pane.get_by_role("button", name=label, exact=True).click()
    goal_bar(page, index).get_by_role("button", name="保存原生输入框为 Goal", exact=True).wait_for(state="visible")


def save_goal(page, text, editing=False, index=0, via="button"):
    """Explicitly replace the native draft and save it as the current Goal."""
    open_goal_editor(page, editing=editing, index=index)
    editor = native_editor(page, index)
    editor.fill(text)
    if via == "button":
        goal_bar(page, index).get_by_role("button", name="保存原生输入框为 Goal", exact=True).click()
    elif via == "send":
        pane_frame(page, index).get_by_test_id("send-button").click()
    elif via == "enter":
        editor.press("Enter")
    else:
        raise ValueError("Unknown Goal save interaction: " + via)


def cancel_goal_edit(page, index=0):
    goal_bar(page, index).get_by_role("button", name="取消 Goal 编辑", exact=True).click()
