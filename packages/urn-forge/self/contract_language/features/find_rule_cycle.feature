Feature: A rule that uses itself

  A rule cannot use itself, directly or through the rules that it uses: the compiler could not put it
  in place. Such a rule is rule-syntax, with the cycle in its message.

  Scenario Outline: A rule that comes back to itself has a cycle
    When I run "find_rule_cycle" with:
      | rule_graph | start_rule |
      | <graph>    | <start>    |
    Then the output is "cycle_found":
      | rule_cycle |
      | <cycle>    |

    Examples:
      | graph                                                                                                                          | start | cycle                |
      | [{"rule_name": "a", "used_rule_names": ["a"]}]                                                                                 | a     | ["a", "a"]           |
      | [{"rule_name": "a", "used_rule_names": ["b"]}, {"rule_name": "b", "used_rule_names": ["c"]}, {"rule_name": "c", "used_rule_names": ["a"]}] | a | ["a", "b", "c", "a"] |

  Scenario Outline: A rule that does not come back to itself has no cycle
    When I run "find_rule_cycle" with:
      | rule_graph | start_rule |
      | <graph>    | <start>    |
    Then the output is "no_cycle"

    Examples:
      | graph                                                                                                    | start |
      | [{"rule_name": "a", "used_rule_names": ["b"]}, {"rule_name": "b", "used_rule_names": []}]                | a     |
      | [{"rule_name": "a", "used_rule_names": ["b"]}, {"rule_name": "b", "used_rule_names": ["b"]}]             | a     |

  Scenario: A cycle has a rule and its way back
    When I check a "cycle_found" with:
      | rule_cycle |
      | ["a"]      |
    Then the value is rejected by "minItems" of "rule_cycle"
