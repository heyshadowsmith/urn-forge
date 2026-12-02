Feature: The guards of the outputs

  Either no output of an operation has a guard, or each output but the last has when, and the last is
  otherwise. Thus the outputs exclude each other and cover each input. An operation with one output
  needs no guard. A mix is manifest-shape, at its output.

  Scenario Outline: Correct guards are accepted
    When I run "judge_guards" with:
      | output_guards |
      | <guards>      |
    Then the output is "guards_accepted"

    Examples:
      | guards                                                                                                                                 |
      | [{"output_name": "thud", "guard_kind": "none"}, {"output_name": "soft_landing", "guard_kind": "none"}]                                 |
      | [{"output_name": "thud", "guard_kind": "when"}, {"output_name": "soft_landing", "guard_kind": "otherwise"}]                            |
      | [{"output_name": "splat", "guard_kind": "when"}, {"output_name": "thud", "guard_kind": "when"}, {"output_name": "soft_landing", "guard_kind": "otherwise"}] |
      | [{"output_name": "falling", "guard_kind": "none"}]                                                                                     |

  Scenario Outline: Incorrect guards are refused, with each problem
    When I run "judge_guards" with:
      | output_guards |
      | <guards>      |
    Then the output is "guards_refused":
      | guard_problem_texts |
      | <problems>          |

    Examples:
      | guards                                                                                                         | problems                                                                    |
      | [{"output_name": "thud", "guard_kind": "when"}, {"output_name": "soft_landing", "guard_kind": "none"}]         | ["is the last output: give it otherwise, as the outputs have when"]         |
      | [{"output_name": "thud", "guard_kind": "none"}, {"output_name": "soft_landing", "guard_kind": "otherwise"}]    | ["needs when, as each other output of the operation has"]                   |
      | [{"output_name": "thud", "guard_kind": "otherwise"}, {"output_name": "soft_landing", "guard_kind": "otherwise"}] | ["is otherwise: only the last output can be otherwise"]                   |
      | [{"output_name": "falling", "guard_kind": "otherwise"}]                                                        | ["has one output: it needs no when and no otherwise"]                       |

  Scenario Outline: A request or an answer that breaks a rule is rejected
    When I check a "<definition>" with:
      | <column> |
      | <value>  |
    Then the value is rejected by "<rule>" of "<checked>"

    Examples:
      | definition     | column              | value                                              | rule     | checked             |
      | guards_request | output_guards       | []                                                 | minItems | output_guards       |
      | guards_request | output_guards       | [{"output_name": "thud", "guard_kind": "maybe"}]   | enum     | guard_kind          |
      | guard_problems | guard_problem_texts | []                                                 | minItems | guard_problem_texts |
