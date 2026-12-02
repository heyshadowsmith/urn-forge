Feature: The meaning of a rule for diff and gate 5

  diff and gate 5 compare a rule by its meaning, not by its text: each argument in place of its
  parameter, each rule that it uses in place, each number in one form, the names of macros and of
  cel.bind by their depth, and each chain of && or of || in any order. So a rule that moves a number into
  an argument, or an expression into a rule that it uses, keeps its meaning.

  Scenario Outline: A rule with another text keeps its meaning
    When I run "judge_rule_change" with:
      | old_rule | new_rule | used_rules |
      | <old>    | <new>    | <used>     |
    Then the output is "same_meaning"

    Examples:
      | old                                                                   | new                                                                                     | used                                                                                                                    |
      | {"rule_text": "output.rise == -700.0", "rule_arguments": {}}          | {"rule_text": "output.rise == -rise", "rule_arguments": {"rise": 700}}                  | []                                                                                                                      |
      | {"rule_text": "self.x <= 384400", "rule_arguments": {}}               | {"rule_text": "self.x <= 620 * 620", "rule_arguments": {}}                              | []                                                                                                                      |
      | {"rule_text": "input.a && input.b && input.c", "rule_arguments": {}}  | {"rule_text": "input.c && (input.b && input.a)", "rule_arguments": {}}                  | []                                                                                                                      |
      | {"rule_text": "input.a \|\| input.b", "rule_arguments": {}}           | {"rule_text": "input.b \|\| input.a \|\| input.b", "rule_arguments": {}}                | []                                                                                                                      |
      | {"rule_text": "self.items.all(x, x > 0)", "rule_arguments": {}}       | {"rule_text": "self.items.all(item, item > 0)", "rule_arguments": {}}                   | []                                                                                                                      |
      | {"rule_text": "input.pressed && input.fall_speed > 100.0", "rule_arguments": {}} | {"rule_text": "input.pressed && falls_fast(100.0)", "rule_arguments": {}}    | [{"rule_name": "falls_fast", "parameter_names": ["speed"], "rule_text": "input.fall_speed > speed"}]                    |

  Scenario Outline: A rule with another meaning is a change
    When I run "judge_rule_change" with:
      | old_rule | new_rule | used_rules |
      | <old>    | <new>    | <used>     |
    Then the output is "other_meaning"

    Examples:
      | old                                                                   | new                                                                     | used                                                                                                 |
      | {"rule_text": "output.rise == -rise", "rule_arguments": {"rise": 700}} | {"rule_text": "output.rise == -rise", "rule_arguments": {"rise": 720}} | []                                                                                                   |
      | {"rule_text": "self.x / 2 == 3", "rule_arguments": {}}                | {"rule_text": "self.x / 4 == 3", "rule_arguments": {}}                  | []                                                                                                   |
      | {"rule_text": "input.a && input.b \|\| input.c", "rule_arguments": {}} | {"rule_text": "input.a && (input.b \|\| input.c)", "rule_arguments": {}} | []                                                                                                 |
      | {"rule_text": "input.pressed && falls_fast(100.0)", "rule_arguments": {}} | {"rule_text": "input.pressed && falls_fast(140.0)", "rule_arguments": {}} | [{"rule_name": "falls_fast", "parameter_names": ["speed"], "rule_text": "input.fall_speed > speed"}] |
