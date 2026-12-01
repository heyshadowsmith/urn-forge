Feature: The report of a command

  With --format json, init, compile, verify, test and diff write one object: ok, the problems, and what
  the command found. A key that does not apply is absent. A command with an error does not pass,
  verify does not pass when a gate fails, and test does not pass when a scenario fails. urn-forge checks each report against this contract before
  it writes it.

  Scenario: A report of init gives each file of the starter
    When I check a "init_report" with:
      | ok   | files                                                                                     | problems |
      | true | [{"status": "wrote", "path": "starter.manifest.yaml"}, {"status": "kept", "path": "AGENTS.md"}] | []       |
    Then the value is accepted

  Scenario: A report of compile gives each generated file
    When I check a "compile_report" with:
      | ok   | files                                                                                              | problems |
      | true | [{"domain": "urn:demo:booking", "status": "wrote", "path": "src/generated/booking.generated.ts"}] | []       |
    Then the value is accepted

  Scenario: A report of verify gives each gate and each problem with its place
    When I check a "verify_report" with:
      | ok   | gates                                                                              | domains                                                                                                    | warnings | problems |
      | true | [{"domain": "urn:demo:booking", "gate": 3, "name": "gherkin", "pass": true, "summary": "3 feature(s)"}] | [{"urn": "urn:demo:booking", "gates": [{"gate": 3, "name": "gherkin", "pass": true, "summary": "3 feature(s)"}]}] | 1        | [{"code": "deprecated-use", "severity": "warning", "file": "booking.manifest.yaml", "line": 12, "path": ["definitions", "note", 0], "domain": "urn:demo:booking", "message": "note uses the deprecated definition text", "fix": "Move the use."}] |
    Then the value is accepted

  Scenario: A report of diff gives each change and the verdict of the versions
    When I check a "diff_report" with:
      | ok   | from  | to    | breaking | changes                                                                                     | allowed | why                     | problems |
      | true | 1.0.0 | 2.0.0 | 1        | [{"class": "breaking", "place": "urn:demo:booking:definition:note", "message": "the definition is removed"}] | true    | the major version is new | []       |
    Then the value is accepted

  Scenario Outline: A report that breaks a rule is not a report
    When I check a "<report>" with:
      | ok   | files   | gates   | domains   | warnings   | breaking   | changes   | problems   |
      | <ok> | <files> | <gates> | <domains> | <warnings> | <breaking> | <changes> | <problems> |
    Then the value is rejected by "<rule>" of "<definition>"

    Examples:
      | rule                | definition     | report         | ok    | files                                                     | gates                                                            | domains                                | warnings | breaking | changes                                         | problems                                                                                          |
      | required            | compile_report | compile_report | true  |                                                           |                                                                  |                                        |          |          |                                                 |                                                                                                   |
      | an_error_fails | compile_report | compile_report | true | [] |  |  |  |  |  | [{"code": "usage", "severity": "error", "message": "M", "fix": "F"}] |
      | required            | written_file   | compile_report | true  | [{"domain": "urn:a:b", "status": "wrote"}]                |                                                                  |                                        |          |          |                                                 | []                                                                                                |
      | enum                | write_status   | compile_report | true  | [{"domain": "urn:a:b", "status": "kept", "path": "a.ts"}] |                                                                  |                                        |          |          |                                                 | []                                                                                                |
      | minLength           | file_path      | compile_report | true  | [{"domain": "urn:a:b", "status": "wrote", "path": ""}]   |                                                                  |                                        |          |          |                                                 | []                                                                                                |
      | required            | problem        | compile_report | false |                                                           |                                                                  |                                        |          |          |                                                 | [{"code": "usage", "severity": "error", "message": "M"}]                                          |
      | pattern             | problem_message | compile_report | false |                                                          |                                                                  |                                        |          |          |                                                 | [{"code": "usage", "severity": "error", "message": " ", "fix": "F"}]                              |
      | minimum             | line_number    | compile_report | false |                                                           |                                                                  |                                        |          |          |                                                 | [{"code": "usage", "severity": "error", "line": 0, "message": "M", "fix": "F"}]                   |
      | minimum             | key_index      | compile_report | false |                                                           |                                                                  |                                        |          |          |                                                 | [{"code": "usage", "severity": "error", "path": ["rules", -1], "message": "M", "fix": "F"}]       |
      | required            | init_report    | init_report    | true  |                                                           |                                                                  |                                        |          |          |                                                 |                                                                                                   |
      | an_error_fails | init_report | init_report | true | [] |  |  |  |  |  | [{"code": "init-conflict", "severity": "error", "message": "M", "fix": "F"}] |
      | required            | init_file      | init_report    | true  | [{"status": "wrote"}]                                      |                                                                  |                                        |          |          |                                                 | []                                                                                                |
      | enum                | init_status    | init_report    | true  | [{"status": "removed", "path": "a.ts"}]                  |                                                                  |                                        |          |          |                                                 | []                                                                                                |
      | required            | verify_report  | verify_report  | true  |                                                           |                                                                  |                                        |          |          |                                                 |                                                                                                   |
      | an_error_fails | verify_report | verify_report | true |  | [] | [] | 0 |  |  | [{"code": "drift", "severity": "error", "message": "M", "fix": "F"}] |
      | a_failed_gate_fails | verify_report | verify_report | true |  | [{"gate": 4, "name": "drift", "pass": false, "summary": "S"}] | [] | 0 |  |  | [] |
      | required            | gate_report    | verify_report  | false |                                                           | [{"gate": 4, "name": "drift", "pass": false}]                    |                                        |          |          |                                                 | []                                                                                                |
      | required            | domain_report  | verify_report  | false |                                                           |                                                                  | [{"gates": []}]                        |          |          |                                                 | []                                                                                                |
      | minimum             | warning_count  | verify_report  | true  |                                                           |                                                                  |                                        | -1       |          |                                                 | []                                                                                                |
      | required            | diff_report    | diff_report    | true  |                                                           |                                                                  |                                        |          |          |                                                 |                                                                                                   |
      | an_error_fails | diff_report | diff_report | true |  |  |  |  |  | [] | [{"code": "usage", "severity": "error", "message": "M", "fix": "F"}] |
      | minimum             | breaking_count | diff_report    | false |                                                           |                                                                  |                                        |          | -1       |                                                 | []                                                                                                |
      | required            | change         | diff_report    | false |                                                           |                                                                  |                                        |          |          | [{"class": "breaking", "place": "urn:a:b"}]     | []                                                                                                |
      | enum                | change_class   | diff_report    | false |                                                           |                                                                  |                                        |          |          | [{"class": "minor", "place": "urn:a:b", "message": "M"}] | []                                                                                       |

  Scenario: A report of test gives the scenarios of each domain
    When I check a "test_report" with:
      | ok   | domains                                                                                | problems |
      | true | [{"domain": "urn:demo:booking", "scenarios": 29, "passed": 29, "failed": 0, "steps": 58}] | []       |
    Then the value is accepted

  Scenario Outline: A report of test that breaks a rule is not a report
    When I check a "test_report" with:
      | ok   | domains   | problems   |
      | <ok> | <domains> | <problems> |
    Then the value is rejected by "<rule>" of "<definition>"

    Examples:
      | rule                    | definition         | ok    | domains                                                                          | problems                                                                       |
      | required                | test_report        | true  |                                                                                  | []                                                                             |
      | an_error_fails          | test_report        | true  | []                                                                               | [{"code": "scenario-failed", "severity": "error", "message": "M", "fix": "F"}] |
      | a_failed_scenario_fails | test_report        | true  | [{"domain": "urn:a:b", "scenarios": 1, "passed": 0, "failed": 1, "steps": 2}]   | []                                                                             |
      | required                | test_domain_report | false | [{"domain": "urn:a:b"}]                                                          | []                                                                             |
      | minimum                 | scenario_count     | false | [{"domain": "urn:a:b", "scenarios": -1, "passed": 0, "failed": 0, "steps": 0}]  | []                                                                             |
      | minimum                 | step_count         | false | [{"domain": "urn:a:b", "scenarios": 0, "passed": 0, "failed": 0, "steps": -1}]  | []                                                                             |
