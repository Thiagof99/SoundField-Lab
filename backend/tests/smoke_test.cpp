#include <array>
#include <iostream>
#include <span>

int main()
{
    const std::array values{1, 2, 3};
    const std::span view{values};

    if (view.size() != 3 || view[1] != 2) {
        std::cerr << "C++20 smoke test failed\n";
        return 1;
    }

    return 0;
}
